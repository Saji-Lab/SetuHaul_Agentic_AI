import hashlib
import logging
import sqlite3
from datetime import datetime
from pathlib import Path

from database.connection import DB_PATH

logger = logging.getLogger(__name__)

BASE_DIR = Path(__file__).resolve().parent
MIGRATIONS_DIR = BASE_DIR / "migrations"
BACKUP_DIR = BASE_DIR / "backups"


def discover_migrations(migrations_dir: Path) -> list[Path]:
    """Return numbered SQL migrations in version order."""

    migration_files = sorted(migrations_dir.glob("*.sql"))

    for path in migration_files:
        version = path.stem.split("_", 1)[0]

        if not version.isdigit():
            raise ValueError(
                f"Invalid migration filename: {path.name}. "
                "Expected format: 001_description.sql"
            )

    versions = [
        path.stem.split("_", 1)[0]
        for path in migration_files
    ]

    if len(versions) != len(set(versions)):
        raise ValueError("Duplicate migration versions detected.")

    if not migration_files:
        raise FileNotFoundError(
            f"No SQL migration files found in {migrations_dir}"
        )

    return migration_files


def create_database_backup(
    connection: sqlite3.Connection,
    backup_dir: Path,
) -> Path:
    """Create a consistent SQLite backup before applying migrations."""

    backup_dir.mkdir(parents=True, exist_ok=True)

    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    backup_path = backup_dir / (
        f"setuhaul_backup_{timestamp}.db"
    )

    backup_connection = sqlite3.connect(backup_path)

    try:
        connection.backup(backup_connection)
    finally:
        backup_connection.close()

    return backup_path


def ensure_migration_history(
    connection: sqlite3.Connection,
) -> None:
    """Create the migration history table if it does not exist."""

    connection.execute(
        """
        CREATE TABLE IF NOT EXISTS schema_migrations (
            migration_version TEXT PRIMARY KEY,
            migration_name TEXT NOT NULL UNIQUE,
            checksum_sha256 TEXT NOT NULL,
            applied_at TEXT NOT NULL
        )
        """
    )

    connection.commit()


def run_migration(
    db_path: Path = DB_PATH,
    migrations_dir: Path = MIGRATIONS_DIR,
    backup_dir: Path = BACKUP_DIR,
) -> None:
    """Apply pending SQL migrations in numerical order."""

    db_path = Path(db_path)
    migrations_dir = Path(migrations_dir)
    backup_dir = Path(backup_dir)

    if not db_path.is_file():
        raise FileNotFoundError(
            f"Database file not found: {db_path}"
        )

    migration_files = discover_migrations(migrations_dir)

    connection = None
    backup_path = None

    try:
        connection = sqlite3.connect(
            db_path,
            timeout=10,
        )

        connection.execute("PRAGMA foreign_keys = ON")

        # Read previously applied migration records.
        history_table_exists = connection.execute(
            """
            SELECT 1
            FROM sqlite_master
            WHERE type = 'table'
              AND name = 'schema_migrations'
            """
        ).fetchone()

        if history_table_exists:
            applied_rows = connection.execute(
                """
                SELECT
                    migration_version,
                    migration_name,
                    checksum_sha256
                FROM schema_migrations
                """
            ).fetchall()
        else:
            applied_rows = []

        applied = {
            row[0]: {
                "name": row[1],
                "checksum": row[2],
            }
            for row in applied_rows
        }

        migration_by_version = {
            path.stem.split("_", 1)[0]: path
            for path in migration_files
        }

        # Do not silently proceed if an applied migration is missing.
        missing_files = set(applied) - set(migration_by_version)

        if missing_files:
            raise RuntimeError(
                "Previously applied migration files are missing: "
                f"{sorted(missing_files)}"
            )

        pending = []

        for migration_path in migration_files:
            version = migration_path.stem.split("_", 1)[0]

            migration_bytes = migration_path.read_bytes()
            checksum = hashlib.sha256(
                migration_bytes
            ).hexdigest()

            previous = applied.get(version)

            if previous:
                if previous["name"] != migration_path.name:
                    raise RuntimeError(
                        f"Migration {version} has been renamed. "
                        "Do not rename an applied migration."
                    )

                if previous["checksum"] != checksum:
                    raise RuntimeError(
                        f"Applied migration {version} has been modified. "
                        "Create a new migration instead."
                    )

                continue

            pending.append(
                (migration_path, version, checksum)
            )

        # Back up the original database before the first pending migration.
        if pending:
            backup_path = create_database_backup(
                connection,
                backup_dir,
            )

            logger.info(
                "Database backup created: %s",
                backup_path,
            )

        ensure_migration_history(connection)

        applied_now = []

        for migration_path, version, checksum in pending:
            logger.info(
                "Applying migration %s",
                migration_path.name,
            )

            migration_sql = migration_path.read_text(
                encoding="utf-8"
            )

            # Each migration controls its own SQL transaction.
            connection.executescript(migration_sql)

            # Validate referential integrity after the migration.
            foreign_key_errors = connection.execute(
                "PRAGMA foreign_key_check"
            ).fetchall()

            if foreign_key_errors:
                raise RuntimeError(
                    "Foreign key violations after migration "
                    f"{migration_path.name}: {foreign_key_errors}"
                )

            connection.execute(
                """
                INSERT INTO schema_migrations (
                    migration_version,
                    migration_name,
                    checksum_sha256,
                    applied_at
                )
                VALUES (?, ?, ?, ?)
                """,
                (
                    version,
                    migration_path.name,
                    checksum,
                    datetime.now().astimezone().isoformat(),
                ),
            )

            connection.commit()
            applied_now.append(migration_path.name)

            logger.info(
                "Migration applied successfully: %s",
                migration_path.name,
            )

        print("Migration process completed successfully.")
        print(f"Migrations applied now: {applied_now}")
        print(
            f"Previously applied migrations: "
            f"{len(applied) + len(pending) - len(applied_now)}"
        )

        if backup_path:
            print(f"Database backup: {backup_path}")
        else:
            print("No backup required; no pending migrations.")

    except Exception:
        if connection is not None and connection.in_transaction:
            connection.rollback()

        logger.exception("Database migration failed.")
        raise

    finally:
        if connection is not None:
            connection.close()


if __name__ == "__main__":
    run_migration()
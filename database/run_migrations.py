
import logging
import sqlite3
from datetime import datetime
from pathlib import Path

from database.connection import DB_PATH

logger = logging.getLogger(__name__)

BASE_DIR = Path(__file__).resolve().parent
MIGRATIONS_DIR = BASE_DIR / "migrations"
BACKUP_DIR = BASE_DIR / "backups"

MIGRATION_FILE = (
    MIGRATIONS_DIR / "001_application_workflow.sql"
)

NEW_TABLES = {
    "approval_requests",
    "audit_events",
}


def create_database_backup(connection: sqlite3.Connection) -> Path:
    BACKUP_DIR.mkdir(parents=True, exist_ok=True)

    timestamp = datetime.now().strftime("%Y%m%d_%H%M%S")
    backup_path = BACKUP_DIR / f"setuhaul_backup_{timestamp}.db"

    backup_connection = sqlite3.connect(backup_path)

    try:
        connection.backup(backup_connection)
    finally:
        backup_connection.close()

    return backup_path


def run_migration() -> None:
    if not DB_PATH.is_file():
        raise FileNotFoundError(
            f"Database file not found: {DB_PATH}"
        )

    if not MIGRATION_FILE.is_file():
        raise FileNotFoundError(
            f"Migration file not found: {MIGRATION_FILE}"
        )

    connection = None

    try:
        connection = sqlite3.connect(
            DB_PATH,
            timeout=10
        )
        connection.execute("PRAGMA foreign_keys = ON")

        # Capture existing tables before migration.
        original_tables = {
            row[0]
            for row in connection.execute("""
                SELECT name
                FROM sqlite_master
                WHERE type = 'table'
                  AND name NOT LIKE 'sqlite_%'
            """).fetchall()
        }

        backup_path = create_database_backup(connection)
        logger.info("Database backup created: %s", backup_path)

        # Read and execute the migration script.
        migration_sql = MIGRATION_FILE.read_text(
            encoding="utf-8"
        )
        connection.executescript(migration_sql)

        # Verify that no existing tables were removed.
        final_tables = {
            row[0]
            for row in connection.execute("""
                SELECT name
                FROM sqlite_master
                WHERE type = 'table'
                  AND name NOT LIKE 'sqlite_%'
            """).fetchall()
        }

        missing_tables = original_tables - final_tables

        if missing_tables:
            raise RuntimeError(
                f"Original tables missing after migration: "
                f"{sorted(missing_tables)}"
            )

        # Verify that both new tables exist.
        missing_new_tables = NEW_TABLES - final_tables

        if missing_new_tables:
            raise RuntimeError(
                f"New tables were not created: "
                f"{sorted(missing_new_tables)}"
            )

        # Verify indexes.
        indexes = {
            row[0]
            for row in connection.execute("""
                SELECT name
                FROM sqlite_master
                WHERE type = 'index'
            """).fetchall()
        }

        expected_indexes = {
            "idx_approval_status",
            "idx_approval_shipment",
            "idx_audit_shipment",
            "idx_audit_timestamp",
        }

        missing_indexes = expected_indexes - indexes

        if missing_indexes:
            raise RuntimeError(
                f"Indexes missing: {sorted(missing_indexes)}"
            )

        # Verify foreign key integrity.
        foreign_key_errors = connection.execute(
            "PRAGMA foreign_key_check"
        ).fetchall()

        if foreign_key_errors:
            raise RuntimeError(
                f"Foreign key violations: {foreign_key_errors}"
            )

        logger.info(
            "Migration successful. Original tables: %s, "
            "final tables: %s",
            len(original_tables),
            len(final_tables),
        )

        print("Migration completed successfully.")
        print(f"Original tables preserved: {len(original_tables)}")
        print(f"New tables created: {sorted(NEW_TABLES)}")
        print(f"Total tables now: {len(final_tables)}")
        print(f"Backup: {backup_path}")

    except Exception:
        if connection is not None:
            connection.rollback()

        logger.exception("Database migration failed.")
        raise

    finally:
        if connection is not None:
            connection.close()


if __name__ == "__main__":
    run_migration()

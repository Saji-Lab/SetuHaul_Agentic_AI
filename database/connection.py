
import os
import sqlite3
import logging
from pathlib import Path

logger = logging.getLogger(__name__)

# Resolve the database file location
BASE_DIR = Path(__file__).resolve().parent
DB_PATH = Path(
    os.getenv("SETUHAUL_DB_PATH", "").strip()
    or BASE_DIR / "setuhaul_freight_operations.db"
)

# Database configuration
CONNECTION_TIMEOUT = 10


def get_connection():
    """
    Create and return a new SQLite database connection.

    Each caller owns its connection and must close it.
    """

    if not DB_PATH.is_file():
        logger.error("Database file is missing: %s", DB_PATH)
        raise FileNotFoundError(
            "SetuHaul database file is unavailable."
        )

    try:
        connection = sqlite3.connect(
            database=DB_PATH,
            timeout=CONNECTION_TIMEOUT
        )

        # Return rows that support column-name access
        connection.row_factory = sqlite3.Row

        # Enforce foreign key constraints
        connection.execute("PRAGMA foreign_keys = ON")

        # Set the maximum lock wait time
        connection.execute("PRAGMA busy_timeout = 10000")

        logger.debug("Database connection established.")

        return connection

    except sqlite3.Error as error:
        logger.exception("Database connection failed.")

        raise ConnectionError(
            "Unable to connect to the SetuHaul database."
        ) from error


def check_database_health():
    """
    Verify that the database is accessible and responsive.
    """

    connection = None

    try:
        connection = get_connection()

        result = connection.execute(
            "SELECT 1"
        ).fetchone()

        return result[0] == 1

    except (ConnectionError, FileNotFoundError, sqlite3.Error):
        logger.exception("Database health check failed.")
        return False

    finally:
        if connection is not None:
            connection.close()

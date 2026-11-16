
import sqlite3

from database.connection import DB_PATH


def test_migration_tables():

    connection = sqlite3.connect(DB_PATH)

    tables = connection.execute("""
        SELECT name
        FROM sqlite_master
        WHERE type = 'table'
          AND name NOT LIKE 'sqlite_%'
        ORDER BY name
    """).fetchall()

    connection.close()

    table_names = {row[0] for row in tables}

    assert "approval_requests" in table_names
    assert "audit_events" in table_names

    print(f"Total tables: {len(table_names)}")
    print("Approval workflow tables verified.")
    print(sorted(table_names))


if __name__ == "__main__":
    test_migration_tables()


from database.connection import get_connection, check_database_health


def test_connection():

    print("\n--- SETUHAUL DATABASE CONNECTION TEST ---")

    connection = None

    try:
        # Test 1: Establish connection
        connection = get_connection()
        print("PASS: Database connection established.")

        # Test 2: Execute a query
        result = connection.execute("SELECT 1").fetchone()

        if result[0] == 1:
            print("PASS: Database query executed successfully.")

        # Test 3: Retrieve database tables
        tables = connection.execute("""
            SELECT name
            FROM sqlite_master
            WHERE type = 'table'
            ORDER BY name
        """).fetchall()

        print(f"\nPASS: Found {len(tables)} tables.")

        for table in tables:
            print(f" - {table['name']}")

    except Exception as error:
        print(f"\nFAIL: {type(error).__name__}: {error}")

    finally:
        if connection is not None:
            connection.close()
            print("\nDatabase connection closed.")

    # Test 4: Health check
    if check_database_health():
        print("PASS: Database health check successful.")
    else:
        print("FAIL: Database health check unsuccessful.")


if __name__ == "__main__":
    test_connection()

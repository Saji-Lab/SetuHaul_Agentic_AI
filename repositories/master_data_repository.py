
import logging

from database.connection import get_connection

logger = logging.getLogger(__name__)


def _fetch_all(table_name: str, order_column: str) -> list[dict]:
    """
    Internal helper to retrieve rows from an approved master table.

    Table and column names are supplied only by the functions below.
    """

    connection = None

    try:
        connection = get_connection()

        query = f"""
            SELECT *
            FROM {table_name}
            ORDER BY {order_column}
        """

        cursor = connection.cursor()
        cursor.execute(query)

        results = cursor.fetchall()
        records = [dict(row) for row in results]

        logger.info(
            "Retrieved %s records from %s.",
            len(records),
            table_name
        )

        return records

    except Exception:
        logger.exception(
            "Unable to retrieve data from %s.",
            table_name
        )
        raise

    finally:
        if connection is not None:
            connection.close()


def get_vehicle_types() -> list[dict]:
    return _fetch_all("vehicle_types", "vehicle_type_code")


def get_facilities() -> list[dict]:
    return _fetch_all("facilities", "facility_id")


def get_carriers() -> list[dict]:
    return _fetch_all("carriers", "carrier_id")


def get_docks() -> list[dict]:
    return _fetch_all("docks", "dock_id")


def get_drivers() -> list[dict]:
    return _fetch_all("drivers", "driver_id")


def get_vehicles() -> list[dict]:
    return _fetch_all("vehicles", "vehicle_id")


def get_facility_contacts() -> list[dict]:
    return _fetch_all("facility_contacts", "contact_id")


def get_facility_rules() -> list[dict]:
    return _fetch_all("facility_rules", "rule_id")

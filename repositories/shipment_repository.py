
import logging

from database.connection import get_connection

logger = logging.getLogger(__name__)


def get_shipment_by_id(shipment_id: str):
    """
    Retrieve a shipment using its unique shipment ID.

    Args:
        shipment_id: Unique shipment identifier, e.g. SHP1017.

    Returns:
        dict: Shipment details if found.
        None: If no shipment exists with the given ID.
    """

    if not shipment_id or not shipment_id.strip():
        raise ValueError("Shipment ID cannot be empty.")

    connection = None

    try:
        connection = get_connection()

        query = """
            SELECT
                shipment_id,
                order_reference,
                carrier_id,
                driver_id,
                vehicle_id,
                origin_name,
                origin_city,
                destination_facility_id,
                customer_name,
                product_category,
                load_weight_kg,
                pallet_count,
                required_dock_type,
                temperature_control_required,
                priority_code,
                planned_departure_ts,
                actual_departure_ts,
                original_eta_ts,
                latest_eta_ts,
                expected_unload_min,
                current_status
            FROM shipments
            WHERE shipment_id = ?
        """

        cursor = connection.cursor()

        # Parameterised query protects against SQL injection
        cursor.execute(query, (shipment_id.strip(),))

        result = cursor.fetchone()

        if result is None:
            logger.info("Shipment not found: %s", shipment_id)
            return None

        logger.info("Shipment retrieved: %s", shipment_id)

        return dict(result)

    except Exception:
        logger.exception(
            "Error retrieving shipment: %s", shipment_id
        )
        raise

    finally:
        if connection is not None:
            connection.close()

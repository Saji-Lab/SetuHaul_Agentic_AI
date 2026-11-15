
import logging

from repositories.shipment_repository import get_shipment_by_id

logger = logging.getLogger(__name__)


def fetch_shipment_details(shipment_id: str) -> dict:
    """
    Retrieve shipment details and return a structured response.
    """

    if not shipment_id or not shipment_id.strip():
        return {
            "success": False,
            "message": "Shipment ID is required.",
            "data": None
        }

    try:
        shipment = get_shipment_by_id(shipment_id.strip())

        if shipment is None:
            return {
                "success": False,
                "message": f"No shipment found for {shipment_id}.",
                "data": None
            }

        return {
            "success": True,
            "message": "Shipment retrieved successfully.",
            "data": shipment
        }

    except Exception:
        logger.exception(
            "Shipment service failed for shipment ID: %s",
            shipment_id
        )

        return {
            "success": False,
            "message": "Unable to retrieve shipment details. Please try again.",
            "data": None
        }

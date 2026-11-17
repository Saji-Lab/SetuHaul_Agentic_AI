
import logging

from repositories.queue_repository import (
    add_shipment_to_queue,
    get_facility_queue,
)


logger = logging.getLogger(__name__)


def submit_queue_entry(
    shipment_id: str,
    queue_state: str,
) -> dict:

    if not shipment_id or not shipment_id.strip():
        return {
            "success": False,
            "message": "Shipment ID is required.",
            "data": None,
        }

    if not queue_state or not queue_state.strip():
        return {
            "success": False,
            "message": "Queue state is required.",
            "data": None,
        }

    try:
        result = add_shipment_to_queue(
            shipment_id=shipment_id.strip(),
            queue_state=queue_state.strip(),
        )

        logger.info(
            "Queue entry completed for shipment %s.",
            shipment_id,
        )

        return {
            "success": True,
            "message": "Shipment added to facility queue successfully.",
            "data": result,
        }

    except ValueError as error:
        logger.warning(
            "Queue entry rejected for shipment %s: %s",
            shipment_id,
            error,
        )

        return {
            "success": False,
            "message": str(error),
            "data": None,
        }

    except Exception:
        logger.exception(
            "Unexpected queue service error for shipment %s.",
            shipment_id,
        )

        return {
            "success": False,
            "message": "Unable to add shipment to queue. Please try again.",
            "data": None,
        }


def fetch_facility_queue(facility_id: str) -> dict:

    if not facility_id or not facility_id.strip():
        return {
            "success": False,
            "message": "Facility ID is required.",
            "data": None,
        }

    try:
        queue = get_facility_queue(facility_id.strip())

        return {
            "success": True,
            "message": "Facility queue retrieved successfully.",
            "data": queue,
        }

    except ValueError as error:
        logger.warning(
            "Facility queue retrieval rejected for %s: %s",
            facility_id,
            error,
        )

        return {
            "success": False,
            "message": str(error),
            "data": None,
        }

    except Exception:
        logger.exception(
            "Unable to retrieve facility queue for %s.",
            facility_id,
        )

        return {
            "success": False,
            "message": "Unable to retrieve facility queue. Please try again.",
            "data": None,
        }

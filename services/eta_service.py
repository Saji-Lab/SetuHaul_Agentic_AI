
import logging

from repositories.eta_repository import (
    record_eta_update,
    get_eta_history,
)

logger = logging.getLogger(__name__)


def submit_eta_update(
    shipment_id: str,
    source_type: str,
    declared_eta_ts: str,
    confidence_code: str = "MEDIUM",
    reported_by_driver_id: str | None = None,
    delay_reason_code: str | None = None,
    note: str | None = None,
) -> dict:

    if not shipment_id or not shipment_id.strip():
        return {
            "success": False,
            "message": "Shipment ID is required.",
            "data": None,
        }

    try:
        result = record_eta_update(
            shipment_id=shipment_id.strip(),
            source_type=source_type,
            declared_eta_ts=declared_eta_ts,
            confidence_code=confidence_code,
            reported_by_driver_id=reported_by_driver_id,
            delay_reason_code=delay_reason_code,
            note=note,
        )

        return {
            "success": True,
            "message": "ETA update recorded successfully.",
            "data": result,
        }

    except ValueError as error:
        logger.warning(
            "ETA update rejected for shipment %s: %s",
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
            "ETA service failed for shipment %s.",
            shipment_id,
        )

        return {
            "success": False,
            "message": "Unable to record ETA update. Please try again.",
            "data": None,
        }


def fetch_eta_history(shipment_id: str) -> dict:

    if not shipment_id or not shipment_id.strip():
        return {
            "success": False,
            "message": "Shipment ID is required.",
            "data": None,
        }

    try:
        history = get_eta_history(shipment_id.strip())

        return {
            "success": True,
            "message": "ETA history retrieved successfully.",
            "data": history,
        }

    except ValueError as error:
        return {
            "success": False,
            "message": str(error),
            "data": None,
        }

    except Exception:
        logger.exception(
            "Unable to fetch ETA history for shipment %s.",
            shipment_id,
        )

        return {
            "success": False,
            "message": "Unable to retrieve ETA history.",
            "data": None,
        }

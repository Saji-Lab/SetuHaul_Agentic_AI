
import logging

from repositories.checkin_repository import record_gate_checkin


logger = logging.getLogger(__name__)


def submit_gate_checkin(
    shipment_id: str,
    facility_id: str,
    gate_in_ts: str,
    notes: str | None = None,
) -> dict:

    # Step 1: Validate mandatory inputs.
    if not shipment_id or not shipment_id.strip():
        return {
            "success": False,
            "message": "Shipment ID is required.",
            "data": None,
        }

    if not facility_id or not facility_id.strip():
        return {
            "success": False,
            "message": "Facility ID is required.",
            "data": None,
        }

    if not gate_in_ts or not gate_in_ts.strip():
        return {
            "success": False,
            "message": "Gate-in timestamp is required.",
            "data": None,
        }

    try:
        # Step 2: Call repository to record check-in.
        result = record_gate_checkin(
            shipment_id=shipment_id.strip(),
            facility_id=facility_id.strip(),
            gate_in_ts=gate_in_ts.strip(),
            notes=notes,
        )

        logger.info(
            "Gate check-in completed for shipment %s.",
            shipment_id,
        )

        # Step 3: Return successful response.
        return {
            "success": True,
            "message": "Gate check-in recorded successfully.",
            "data": result,
        }

    except ValueError as error:
        # Step 4: Return expected business validation errors.
        logger.warning(
            "Gate check-in rejected for shipment %s: %s",
            shipment_id,
            error,
        )

        return {
            "success": False,
            "message": str(error),
            "data": None,
        }

    except Exception:
        # Step 5: Hide internal errors from the caller.
        logger.exception(
            "Unexpected gate check-in service error for shipment %s.",
            shipment_id,
        )

        return {
            "success": False,
            "message": (
                "Unable to record gate check-in. Please try again."
            ),
            "data": None,
        }

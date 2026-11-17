
import logging

from repositories.exception_repository import (
    record_driver_exception,
    get_exception_by_id,
    get_exceptions_by_shipment,
)

from repositories.eta_repository import record_eta_update


logger = logging.getLogger(__name__)


# Map driver exception types to the ETA repository's
# accepted delay reason codes.
ETA_DELAY_REASON_MAP = {
    "TRAFFIC": "TRAFFIC",
    "BREAKDOWN": "BREAKDOWN",
    "WEATHER": "WEATHER",
    "DELAY": "OTHER",
    "EARLY_ARRIVAL": "OTHER",
    "DOCK_UNAVAILABLE": "OTHER",
    "UNKNOWN": "OTHER",
}


def submit_driver_exception(
    driver_id: str,
    thread_id: str,
    exception_type: str,
    description: str,
    shipment_id: str | None = None,
    reported_at: str | None = None,
    reported_delay_min: int | None = None,
    declared_eta_ts: str | None = None,
    earliest_acceptable_ts: str | None = None,
    latest_acceptable_ts: str | None = None,
    severity_code: str = "MEDIUM",
    exception_status: str = "OPEN",
    dedupe_key: str | None = None,
) -> dict:

    try:
        # Step 1: Record the structured driver exception.
        exception_result = record_driver_exception(
            driver_id=driver_id,
            thread_id=thread_id,
            shipment_id=shipment_id,
            exception_type=exception_type,
            description=description,
            reported_at=reported_at,
            reported_delay_min=reported_delay_min,
            declared_eta_ts=declared_eta_ts,
            earliest_acceptable_ts=earliest_acceptable_ts,
            latest_acceptable_ts=latest_acceptable_ts,
            severity_code=severity_code,
            exception_status=exception_status,
            dedupe_key=dedupe_key,
        )

        exception_data = exception_result["data"]

        # Step 2: Do not create another ETA update
        # if this exception is a duplicate.
        if exception_result["duplicate"]:
            return {
                "success": True,
                "duplicate": True,
                "exception_recorded": True,
                "eta_updated": False,
                "partial_success": False,
                "message": "Duplicate exception already exists.",
                "data": {
                    "exception": exception_data,
                    "eta_update": None,
                },
            }

        # Step 3: If there is no declared ETA or shipment,
        # the exception can still be recorded successfully.
        if not declared_eta_ts or not shipment_id:
            return {
                "success": True,
                "duplicate": False,
                "exception_recorded": True,
                "eta_updated": False,
                "partial_success": False,
                "message": "Driver exception recorded successfully. No ETA update was required.",
                "data": {
                    "exception": exception_data,
                    "eta_update": None,
                },
            }

        # Step 4: Record the driver's declared ETA.
        delay_reason = ETA_DELAY_REASON_MAP.get(
            exception_type,
            "OTHER",
        )

        try:
            eta_result = record_eta_update(
                shipment_id=shipment_id,
                source_type="DRIVER_DECLARED",
                declared_eta_ts=declared_eta_ts,
                confidence_code="MEDIUM",
                reported_by_driver_id=driver_id,
                delay_reason_code=delay_reason,
                note=f"Driver exception: {description}",
            )

        except Exception:
            logger.exception(
                "Exception recorded, but ETA update failed for shipment %s.",
                shipment_id,
            )

            return {
                "success": False,
                "duplicate": False,
                "exception_recorded": True,
                "eta_updated": False,
                "partial_success": True,
                "message": (
                    "Driver exception was recorded, but the ETA update "
                    "failed. Operations review is required."
                ),
                "data": {
                    "exception": exception_data,
                    "eta_update": None,
                },
            }

        logger.info(
            "Driver exception and ETA update recorded for shipment %s.",
            shipment_id,
        )

        return {
            "success": True,
            "duplicate": False,
            "exception_recorded": True,
            "eta_updated": True,
            "partial_success": False,
            "message": "Driver exception and ETA update recorded successfully.",
            "data": {
                "exception": exception_data,
                "eta_update": eta_result,
            },
        }

    except ValueError as error:
        logger.warning(
            "Driver exception validation failed: %s",
            error,
        )

        return {
            "success": False,
            "duplicate": False,
            "exception_recorded": False,
            "eta_updated": False,
            "partial_success": False,
            "message": str(error),
            "data": None,
        }

    except Exception:
        logger.exception("Unexpected driver exception service error.")

        return {
            "success": False,
            "duplicate": False,
            "exception_recorded": False,
            "eta_updated": False,
            "partial_success": False,
            "message": "Unable to process driver exception. Please try again.",
            "data": None,
        }


def fetch_exception_details(exception_id: str) -> dict:

    if not exception_id or not exception_id.strip():
        return {
            "success": False,
            "message": "Exception ID is required.",
            "data": None,
        }

    try:
        exception = get_exception_by_id(exception_id.strip())

        if exception is None:
            return {
                "success": False,
                "message": "Exception not found.",
                "data": None,
            }

        return {
            "success": True,
            "message": "Exception retrieved successfully.",
            "data": exception,
        }

    except Exception:
        logger.exception(
            "Unable to retrieve exception %s.",
            exception_id,
        )

        return {
            "success": False,
            "message": "Unable to retrieve exception details.",
            "data": None,
        }


def fetch_shipment_exceptions(shipment_id: str) -> dict:

    if not shipment_id or not shipment_id.strip():
        return {
            "success": False,
            "message": "Shipment ID is required.",
            "data": None,
        }

    try:
        exceptions = get_exceptions_by_shipment(
            shipment_id.strip()
        )

        return {
            "success": True,
            "message": "Shipment exception history retrieved successfully.",
            "data": exceptions,
        }

    except Exception:
        logger.exception(
            "Unable to retrieve exceptions for shipment %s.",
            shipment_id,
        )

        return {
            "success": False,
            "message": "Unable to retrieve shipment exception history.",
            "data": None,
        }


import logging

from repositories.booking_repository import (
    create_appointment_from_approval,
)

logger = logging.getLogger(__name__)


def execute_approved_booking(
    approval_request_id: str,
    performed_by: str,
) -> dict:
    """
    Execute an appointment booking using an approved request.

    The repository revalidates approval, slot availability,
    vehicle and dock compatibility, and writes the audit event.
    """

    if (
        not approval_request_id
        or not approval_request_id.strip()
    ):
        return {
            "success": False,
            "message": "Approval request ID is required.",
            "data": None,
            "booking_created": False,
        }

    if not performed_by or not performed_by.strip():
        return {
            "success": False,
            "message": "Performed by is required.",
            "data": None,
            "booking_created": False,
        }

    try:
        booking = create_appointment_from_approval(
            approval_request_id=approval_request_id.strip(),
            performed_by=performed_by.strip(),
        )

        logger.info(
            "Booking service completed for approval request %s.",
            approval_request_id,
        )

        return {
            "success": True,
            "message": "Appointment created successfully.",
            "data": booking,
            "booking_created": True,
        }

    except ValueError as error:
        logger.warning(
            "Booking could not be completed for approval %s: %s",
            approval_request_id,
            error,
        )

        return {
            "success": False,
            "message": str(error),
            "data": None,
            "booking_created": False,
        }

    except Exception:
        logger.exception(
            "Unexpected booking service error for approval %s.",
            approval_request_id,
        )

        return {
            "success": False,
            "message": (
                "Unable to create the appointment. "
                "Please contact the operations team."
            ),
            "data": None,
            "booking_created": False,
        }

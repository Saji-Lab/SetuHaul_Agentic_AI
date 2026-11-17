
import logging

from repositories.booking_repository import (
    create_appointment_from_approval,
    reschedule_appointment_from_approval,
    cancel_appointment_from_approval,
)

logger = logging.getLogger(__name__)


def _execute_booking_action(
    repository_function,
    approval_request_id: str,
    performed_by: str,
    action_name: str,
    success_message: str,
    failure_message: str,
    result_flags: dict,
) -> dict:

    if not approval_request_id or not approval_request_id.strip():
        return {
            "success": False,
            "message": "Approval request ID is required.",
            "data": None,
            **{key: False for key in result_flags},
        }

    if not performed_by or not performed_by.strip():
        return {
            "success": False,
            "message": "Performed by is required.",
            "data": None,
            **{key: False for key in result_flags},
        }

    try:
        result = repository_function(
            approval_request_id=approval_request_id.strip(),
            performed_by=performed_by.strip(),
        )

        logger.info(
            "%s completed for approval request %s.",
            action_name,
            approval_request_id,
        )

        return {
            "success": True,
            "message": success_message,
            "data": result,
            **{key: value for key, value in result_flags.items()},
        }

    except ValueError as error:
        logger.warning(
            "%s could not be completed for approval %s: %s",
            action_name,
            approval_request_id,
            error,
        )

        return {
            "success": False,
            "message": str(error),
            "data": None,
            **{key: False for key in result_flags},
        }

    except Exception:
        logger.exception(
            "Unexpected %s service error for approval %s.",
            action_name,
            approval_request_id,
        )

        return {
            "success": False,
            "message": failure_message,
            "data": None,
            **{key: False for key in result_flags},
        }


def execute_approved_booking(
    approval_request_id: str,
    performed_by: str,
) -> dict:

    return _execute_booking_action(
        repository_function=create_appointment_from_approval,
        approval_request_id=approval_request_id,
        performed_by=performed_by,
        action_name="Appointment creation",
        success_message="Appointment created successfully.",
        failure_message="Unable to create the appointment. Please contact the operations team.",
        result_flags={"booking_created": True},
    )


def execute_approved_reschedule(
    approval_request_id: str,
    performed_by: str,
) -> dict:

    return _execute_booking_action(
        repository_function=reschedule_appointment_from_approval,
        approval_request_id=approval_request_id,
        performed_by=performed_by,
        action_name="Appointment rescheduling",
        success_message="Appointment rescheduled successfully.",
        failure_message="Unable to reschedule appointment.",
        result_flags={"booking_rescheduled": True},
    )


def execute_approved_cancellation(
    approval_request_id: str,
    performed_by: str,
) -> dict:

    return _execute_booking_action(
        repository_function=cancel_appointment_from_approval,
        approval_request_id=approval_request_id,
        performed_by=performed_by,
        action_name="Appointment cancellation",
        success_message="Appointment cancelled successfully.",
        failure_message="Unable to cancel appointment.",
        result_flags={"booking_cancelled": True},
    )

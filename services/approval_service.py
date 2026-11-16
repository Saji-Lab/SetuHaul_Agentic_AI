
import logging

from repositories.approval_repository import (
    get_approval_request,
    get_pending_approval_requests,
    update_approval_status,
)

from repositories.audit_repository import record_audit_event

logger = logging.getLogger(__name__)


def fetch_pending_approvals() -> dict:

    try:
        requests = get_pending_approval_requests()

        return {
            "success": True,
            "message": "Pending approval requests retrieved.",
            "data": requests,
        }

    except Exception:
        logger.exception("Unable to fetch pending approval requests.")

        return {
            "success": False,
            "message": "Unable to retrieve pending approval requests.",
            "data": None,
        }


def fetch_approval_details(
    approval_request_id: str,
) -> dict:

    if not approval_request_id or not approval_request_id.strip():
        return {
            "success": False,
            "message": "Approval request ID is required.",
            "data": None,
        }

    try:
        request = get_approval_request(approval_request_id.strip())

        if request is None:
            return {
                "success": False,
                "message": "Approval request not found.",
                "data": None,
            }

        return {
            "success": True,
            "message": "Approval request retrieved successfully.",
            "data": request,
        }

    except Exception:
        logger.exception(
            "Unable to retrieve approval request %s.",
            approval_request_id,
        )

        return {
            "success": False,
            "message": "Unable to retrieve approval request.",
            "data": None,
        }


def review_approval_request(
    approval_request_id: str,
    decision: str,
    reviewed_by: str,
    review_comments: str | None = None,
    actor_role: str = "OPERATIONS_MANAGER",
) -> dict:

    if not approval_request_id or not approval_request_id.strip():
        return {
            "success": False,
            "message": "Approval request ID is required.",
            "data": None,
        }

    if not reviewed_by or not reviewed_by.strip():
        return {
            "success": False,
            "message": "Reviewer identity is required.",
            "data": None,
        }

    if decision not in {"APPROVED", "REJECTED"}:
        return {
            "success": False,
            "message": "Decision must be APPROVED or REJECTED.",
            "data": None,
        }

    try:
        # 1. Retrieve the existing request.
        existing_request = get_approval_request(
            approval_request_id.strip()
        )

        if existing_request is None:
            return {
                "success": False,
                "message": "Approval request not found.",
                "data": None,
            }

        # 2. Only pending requests can be reviewed.
        if existing_request["approval_status"] != "PENDING":
            return {
                "success": False,
                "message": (
                    "This approval request has already been reviewed."
                ),
                "data": None,
            }

        previous_value = {
            "approval_status": existing_request["approval_status"],
        }

        new_value = {
            "approval_status": decision,
        }

        # 3. Update the approval request.
        updated_request = update_approval_status(
            approval_request_id=approval_request_id.strip(),
            decision=decision,
            reviewed_by=reviewed_by.strip(),
            review_comments=review_comments,
        )

        # 4. Record the corresponding audit event.
        event_type = (
            "APPROVAL_GRANTED"
            if decision == "APPROVED"
            else "APPROVAL_REJECTED"
        )

        audit_event = record_audit_event(
            shipment_id=existing_request["shipment_id"],
            approval_request_id=approval_request_id.strip(),
            event_type=event_type,
            performed_by=reviewed_by.strip(),
            actor_role=actor_role,
            previous_value=previous_value,
            new_value=new_value,
            event_details={
                "requested_action": existing_request["requested_action"],
                "review_comments": review_comments,
            },
            correlation_id=approval_request_id.strip(),
        )

        logger.info(
            "Approval request %s reviewed as %s by %s.",
            approval_request_id,
            decision,
            reviewed_by,
        )

        return {
            "success": True,
            "message": f"Approval request {decision.lower()} successfully.",
            "data": {
                "approval": updated_request,
                "audit_event": audit_event,
                "booking_created": False,
            },
        }

    except ValueError as error:
        logger.warning(
            "Approval review rejected for request %s: %s",
            approval_request_id,
            error,
        )

        return {
            "success": False,
            "message": str(error),
            "data": None,
        }

    except Exception:
        logger.exception(
            "Approval review failed for request %s.",
            approval_request_id,
        )

        return {
            "success": False,
            "message": "Unable to process the approval decision.",
            "data": None,
        }

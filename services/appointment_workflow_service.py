
import logging
from typing import Literal

from schemas.approval import ApprovalContext
from services.decision_policy import evaluate_decision
from repositories.approval_repository import create_approval_request
from services.approval_service import review_approval_request
from services.booking_service import execute_approved_booking

logger = logging.getLogger(__name__)


def process_appointment_request(
    context: ApprovalContext,
    proposed_slot_id: str | None,
    requested_by: str,
    risk_level: Literal[
        "LOW", "MEDIUM", "HIGH", "CRITICAL"
    ] = "LOW",
) -> dict:
    """
    Orchestrate the appointment workflow.

    Evaluates policy, creates an approval request when needed,
    and executes only policy-authorised appointment creation.
    """

    if not requested_by or not requested_by.strip():
        return {
            "success": False,
            "message": "Requested by is required.",
            "decision": None,
            "approval_request": None,
            "booking": None,
        }

    try:
        # 1. Evaluate the deterministic decision policy.
        decision = evaluate_decision(context)

        result = {
            "success": True,
            "message": decision.reason,
            "decision": decision.model_dump(),
            "approval_request": None,
            "booking": None,
        }

        # 2. Information-only requests do not create records.
        if decision.decision == "NO_ACTION":
            return result

        # 3. Hard constraint violations cannot proceed.
        if decision.decision == "BLOCKED":
            return result

        # 4. Validate the proposed slot for booking actions.
        if (
            context.requested_action == "CREATE_APPOINTMENT"
            and not proposed_slot_id
        ):
            return {
                **result,
                "success": False,
                "message": "A proposed slot is required.",
            }

        # 5. Persist the approval request.
        approval = create_approval_request(
            shipment_id=context.shipment_id,
            requested_action=context.requested_action,
            proposed_slot_id=proposed_slot_id,
            request_reason=decision.reason,
            risk_level=risk_level,
            request_context=context.model_dump(mode="json"),
            requested_by=requested_by.strip(),
        )

        result["approval_request"] = approval

        # 6. Human approval is required.
        if decision.decision == "APPROVAL_REQUIRED":
            result["message"] = (
                "Request submitted for operations approval."
            )
            return result

        # 7. Only policy-authorised actions can use this path.
        if (
            decision.decision != "AUTO_ELIGIBLE"
            or not decision.execution_allowed
        ):
            result["message"] = (
                "The request is not eligible for automatic execution."
            )
            return result

        # 8. Automatically approve through the approval service.
        approval_id = approval["approval_request_id"]

        review_result = review_approval_request(
            approval_request_id=approval_id,
            decision="APPROVED",
            reviewed_by="SYSTEM_POLICY_ENGINE",
            review_comments=(
                "Automatically approved by the deterministic "
                "decision policy."
            ),
            actor_role="AUTOMATION_POLICY",
        )

        if not review_result["success"]:
            result["success"] = False
            result["message"] = (
                "Automatic approval could not be completed: "
                + review_result["message"]
            )
            return result

        # 9. Execute booking. Repository revalidates everything.
        booking_result = execute_approved_booking(
            approval_request_id=approval_id,
            performed_by="SYSTEM_POLICY_ENGINE",
        )

        result["booking"] = booking_result
        result["success"] = booking_result["success"]
        result["message"] = booking_result["message"]

        return result

    except ValueError as error:
        logger.warning(
            "Appointment workflow validation failed for shipment %s: %s",
            context.shipment_id,
            error,
        )

        return {
            "success": False,
            "message": str(error),
            "decision": None,
            "approval_request": None,
            "booking": None,
        }

    except Exception:
        logger.exception(
            "Appointment workflow failed for shipment %s.",
            context.shipment_id,
        )

        return {
            "success": False,
            "message": (
                "Unable to process the appointment request. "
                "Please contact operations."
            ),
            "decision": None,
            "approval_request": None,
            "booking": None,
        }

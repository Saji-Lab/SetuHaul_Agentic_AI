
import logging

from schemas.approval import ApprovalContext, ApprovalDecision

logger = logging.getLogger(__name__)


def evaluate_decision(
    context: ApprovalContext
) -> ApprovalDecision:
    """
    Evaluate whether a requested shipment operation
    can proceed automatically, needs approval, or is blocked.
    """

    # 1. Information requests never execute a booking action.
    if context.requested_action == "INFORMATION_ONLY":
        return ApprovalDecision(
            shipment_id=context.shipment_id,
            decision="NO_ACTION",
            reason="Information request only. No booking action required.",
            approval_required=False,
            execution_allowed=False
        )

    # 2. Hard constraints cannot be overridden.
    if context.hard_constraint_violation:
        return ApprovalDecision(
            shipment_id=context.shipment_id,
            decision="BLOCKED",
            reason="The requested operation violates a hard constraint.",
            approval_required=False,
            execution_allowed=False
        )

    # 3. Cancellation always requires human approval.
    if context.requested_action == "CANCEL_APPOINTMENT":
        return ApprovalDecision(
            shipment_id=context.shipment_id,
            decision="APPROVAL_REQUIRED",
            reason="Appointment cancellation requires operations approval.",
            approval_required=True,
            execution_allowed=False
        )

    # 4. Rescheduling requires human approval.
    if context.requested_action == "RESCHEDULE_APPOINTMENT":
        return ApprovalDecision(
            shipment_id=context.shipment_id,
            decision="APPROVAL_REQUIRED",
            reason="Appointment rescheduling requires operations approval.",
            approval_required=True,
            execution_allowed=False
        )

    # 5. Existing booking displacement requires approval.
    if context.displaces_existing_booking:
        return ApprovalDecision(
            shipment_id=context.shipment_id,
            decision="APPROVAL_REQUIRED",
            reason="The operation may displace an existing booking.",
            approval_required=True,
            execution_allowed=False
        )

    # 6. Low-confidence ETA requires approval.
    if context.eta_confidence == "LOW":
        return ApprovalDecision(
            shipment_id=context.shipment_id,
            decision="APPROVAL_REQUIRED",
            reason="ETA confidence is low. Operations approval is required.",
            approval_required=True,
            execution_allowed=False
        )

    # 7. Facility rule overrides require approval.
    if context.requires_facility_override:
        return ApprovalDecision(
            shipment_id=context.shipment_id,
            decision="APPROVAL_REQUIRED",
            reason="A facility rule override requires human approval.",
            approval_required=True,
            execution_allowed=False
        )

    # 8. Operational exceptions require approval.
    if context.operational_exception:
        return ApprovalDecision(
            shipment_id=context.shipment_id,
            decision="APPROVAL_REQUIRED",
            reason="An operational exception requires human review.",
            approval_required=True,
            execution_allowed=False
        )

    # 9. Routine valid booking can be eligible for automation.
    if context.requested_action == "CREATE_APPOINTMENT":
        return ApprovalDecision(
            shipment_id=context.shipment_id,
            decision="AUTO_ELIGIBLE",
            reason="Routine appointment creation is eligible for automated execution.",
            approval_required=False,
            execution_allowed=True
        )

    # 10. Unknown or unsupported workflow combination.
    logger.warning(
        "Unsupported action for shipment %s: %s",
        context.shipment_id,
        context.requested_action
    )

    return ApprovalDecision(
        shipment_id=context.shipment_id,
        decision="BLOCKED",
        reason="Unsupported operation or workflow combination.",
        approval_required=False,
        execution_allowed=False
    )


from schemas.approval import ApprovalContext
from services.decision_policy import evaluate_decision


def test_information_request_returns_no_action():
    context = ApprovalContext(
        shipment_id="SHP1017",
        requested_action="INFORMATION_ONLY"
    )

    result = evaluate_decision(context)

    assert result.decision == "NO_ACTION"
    assert result.execution_allowed is False


def test_routine_booking_is_auto_eligible():
    context = ApprovalContext(
        shipment_id="SHP1017",
        requested_action="CREATE_APPOINTMENT",
        eta_confidence="HIGH"
    )

    result = evaluate_decision(context)

    assert result.decision == "AUTO_ELIGIBLE"
    assert result.execution_allowed is True
    assert result.approval_required is False


def test_hard_constraint_violation_is_blocked():
    context = ApprovalContext(
        shipment_id="SHP1017",
        requested_action="CREATE_APPOINTMENT",
        hard_constraint_violation=True
    )

    result = evaluate_decision(context)

    assert result.decision == "BLOCKED"
    assert result.execution_allowed is False


def test_low_confidence_eta_requires_approval():
    context = ApprovalContext(
        shipment_id="SHP1017",
        requested_action="CREATE_APPOINTMENT",
        eta_confidence="LOW"
    )

    result = evaluate_decision(context)

    assert result.decision == "APPROVAL_REQUIRED"
    assert result.approval_required is True


def test_rescheduling_requires_approval():
    context = ApprovalContext(
        shipment_id="SHP1017",
        requested_action="RESCHEDULE_APPOINTMENT"
    )

    result = evaluate_decision(context)

    assert result.decision == "APPROVAL_REQUIRED"


def test_cancellation_requires_approval():
    context = ApprovalContext(
        shipment_id="SHP1017",
        requested_action="CANCEL_APPOINTMENT"
    )

    result = evaluate_decision(context)

    assert result.decision == "APPROVAL_REQUIRED"


def test_displacing_existing_booking_requires_approval():
    context = ApprovalContext(
        shipment_id="SHP1017",
        requested_action="CREATE_APPOINTMENT",
        displaces_existing_booking=True
    )

    result = evaluate_decision(context)

    assert result.decision == "APPROVAL_REQUIRED"


def test_facility_override_requires_approval():
    context = ApprovalContext(
        shipment_id="SHP1017",
        requested_action="CREATE_APPOINTMENT",
        requires_facility_override=True
    )

    result = evaluate_decision(context)

    assert result.decision == "APPROVAL_REQUIRED"


def test_operational_exception_requires_approval():
    context = ApprovalContext(
        shipment_id="SHP1017",
        requested_action="CREATE_APPOINTMENT",
        operational_exception=True
    )

    result = evaluate_decision(context)

    assert result.decision == "APPROVAL_REQUIRED"
def test_hard_constraint_takes_precedence_over_approval():
    context = ApprovalContext(
        shipment_id="SHP1017",
        requested_action="CREATE_APPOINTMENT",
        eta_confidence="LOW",
        hard_constraint_violation=True
    )

    result = evaluate_decision(context)

    assert result.decision == "BLOCKED"
    assert result.approval_required is False
    assert result.execution_allowed is False
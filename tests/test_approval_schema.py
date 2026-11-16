
import pytest
from pydantic import ValidationError

from schemas.approval import ApprovalContext, ApprovalDecision


def test_valid_approval_context():
    context = ApprovalContext(
        shipment_id="SHP1017",
        requested_action="RESCHEDULE_APPOINTMENT",
        eta_confidence="LOW",
        current_appointment_status="CONFIRMED"
    )

    assert context.shipment_id == "SHP1017"
    assert context.eta_confidence == "LOW"
    assert context.current_appointment_status == "CONFIRMED"


def test_information_only_context():
    context = ApprovalContext(
        shipment_id="SHP1017",
        requested_action="INFORMATION_ONLY"
    )

    assert context.requested_action == "INFORMATION_ONLY"
    assert context.current_appointment_status is None



def test_invalid_eta_confidence():
    invalid_data = {
        "shipment_id": "SHP1017",
        "requested_action": "CREATE_APPOINTMENT",
        "eta_confidence": "VERY_HIGH"
    }

    with pytest.raises(ValidationError):
        ApprovalContext.model_validate(invalid_data)


def test_invalid_appointment_status():
    invalid_data = {
        "shipment_id": "SHP1017",
        "requested_action": "CREATE_APPOINTMENT",
        "current_appointment_status": "BOOKED"
    }

    with pytest.raises(ValidationError):
        ApprovalContext.model_validate(invalid_data)


def test_invalid_requested_action():
    invalid_data = {
        "shipment_id": "SHP1017",
        "requested_action": "BOOK_NOW"
    }

    with pytest.raises(ValidationError):
        ApprovalContext.model_validate(invalid_data)


  
def test_valid_approval_decision():
    decision = ApprovalDecision(
        shipment_id="SHP1017",
        decision="APPROVAL_REQUIRED",
        reason="ETA confidence is low.",
        approval_required=True,
        execution_allowed=False
    )

    assert decision.shipment_id == "SHP1017"
    assert decision.approval_required is True
    assert decision.execution_allowed is False


def test_invalid_policy_decision():
    invalid_data = {
        "shipment_id": "SHP1017",
        "decision": "BOOKING_APPROVED",
        "reason": "Test",
        "approval_required": False,
        "execution_allowed": True
    }

    with pytest.raises(ValidationError):
        ApprovalDecision.model_validate(invalid_data)
 




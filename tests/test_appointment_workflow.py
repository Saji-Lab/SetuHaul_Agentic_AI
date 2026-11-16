
from schemas.approval import ApprovalContext
from services import appointment_workflow_service


def test_information_request_creates_no_approval(monkeypatch):

    def unexpected_call(*args, **kwargs):
        raise AssertionError("No approval or booking should occur.")

    monkeypatch.setattr(
        appointment_workflow_service,
        "create_approval_request",
        unexpected_call,
    )

    context = ApprovalContext(
        shipment_id="SHP1017",
        requested_action="INFORMATION_ONLY",
        eta_confidence="LOW",
    )

    result = appointment_workflow_service.process_appointment_request(
        context=context,
        proposed_slot_id=None,
        requested_by="DRIVER001",
    )

    assert result["success"] is True
    assert result["decision"]["decision"] == "NO_ACTION"
    assert result["approval_request"] is None
    assert result["booking"] is None


def test_hard_constraint_violation_is_blocked(monkeypatch):

    def unexpected_call(*args, **kwargs):
        raise AssertionError("Blocked requests must not proceed.")

    monkeypatch.setattr(
        appointment_workflow_service,
        "create_approval_request",
        unexpected_call,
    )

    context = ApprovalContext(
        shipment_id="SHP1017",
        requested_action="CREATE_APPOINTMENT",
        eta_confidence="HIGH",
        hard_constraint_violation=True,
    )

    result = appointment_workflow_service.process_appointment_request(
        context=context,
        proposed_slot_id="SLOT001",
        requested_by="DRIVER001",
    )

    assert result["success"] is True
    assert result["decision"]["decision"] == "BLOCKED"
    assert result["approval_request"] is None
    assert result["booking"] is None


def test_low_confidence_eta_requires_approval(monkeypatch):

    def mock_create_approval(**kwargs):
        return {
            "approval_request_id": "APPROVAL001",
            "approval_status": "PENDING",
        }

    def unexpected_booking(*args, **kwargs):
        raise AssertionError("Booking must wait for approval.")

    monkeypatch.setattr(
        appointment_workflow_service,
        "create_approval_request",
        mock_create_approval,
    )

    monkeypatch.setattr(
        appointment_workflow_service,
        "execute_approved_booking",
        unexpected_booking,
    )

    context = ApprovalContext(
        shipment_id="SHP1017",
        requested_action="CREATE_APPOINTMENT",
        eta_confidence="LOW",
    )

    result = appointment_workflow_service.process_appointment_request(
        context=context,
        proposed_slot_id="SLOT001",
        requested_by="DRIVER001",
    )

    assert result["success"] is True
    assert result["decision"]["decision"] == "APPROVAL_REQUIRED"
    assert result["approval_request"]["approval_status"] == "PENDING"
    assert result["booking"] is None


def test_auto_eligible_request_executes_booking(monkeypatch):

    def mock_create_approval(**kwargs):
        return {
            "approval_request_id": "APPROVAL002",
            "approval_status": "PENDING",
        }

    def mock_review_approval(**kwargs):
        return {
            "success": True,
            "message": "Approved.",
        }

    def mock_execute_booking(**kwargs):
        return {
            "success": True,
            "message": "Appointment created successfully.",
            "data": {
                "appointment_id": "APT-TEST001",
            },
            "booking_created": True,
        }

    monkeypatch.setattr(
        appointment_workflow_service,
        "create_approval_request",
        mock_create_approval,
    )

    monkeypatch.setattr(
        appointment_workflow_service,
        "review_approval_request",
        mock_review_approval,
    )

    monkeypatch.setattr(
        appointment_workflow_service,
        "execute_approved_booking",
        mock_execute_booking,
    )

    context = ApprovalContext(
        shipment_id="SHP1017",
        requested_action="CREATE_APPOINTMENT",
        eta_confidence="HIGH",
    )

    result = appointment_workflow_service.process_appointment_request(
        context=context,
        proposed_slot_id="SLOT001",
        requested_by="OPERATIONS001",
    )

    assert result["success"] is True
    assert result["decision"]["decision"] == "AUTO_ELIGIBLE"
    assert result["booking"]["booking_created"] is True
    assert result["booking"]["data"]["appointment_id"] == "APT-TEST001"


def test_create_appointment_requires_slot():

    context = ApprovalContext(
        shipment_id="SHP1017",
        requested_action="CREATE_APPOINTMENT",
        eta_confidence="HIGH",
    )

    result = appointment_workflow_service.process_appointment_request(
        context=context,
        proposed_slot_id=None,
        requested_by="OPERATIONS001",
    )

    assert result["success"] is False
    assert "proposed slot" in result["message"].lower()


def test_requested_by_is_required():

    context = ApprovalContext(
        shipment_id="SHP1017",
        requested_action="INFORMATION_ONLY",
    )

    result = appointment_workflow_service.process_appointment_request(
        context=context,
        proposed_slot_id=None,
        requested_by="",
    )

    assert result["success"] is False
    assert "requested by" in result["message"].lower()

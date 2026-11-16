
import pytest

from services import booking_service


def test_successful_booking(monkeypatch):

    expected_booking = {
        "appointment_id": "APT-TEST123",
        "shipment_id": "SHP1017",
        "slot_id": "SLOT-TEST",
        "appointment_status": "PENDING_CONFIRMATION",
        "booking_created": True,
        "audit_event_id": "AUDIT-TEST",
    }

    def mock_create_booking(
        approval_request_id,
        performed_by,
    ):
        return expected_booking

    monkeypatch.setattr(
        booking_service,
        "create_appointment_from_approval",
        mock_create_booking,
    )

    result = booking_service.execute_approved_booking(
        approval_request_id="APPROVAL-TEST",
        performed_by="TEST_MANAGER",
    )

    assert result["success"] is True
    assert result["booking_created"] is True
    assert result["data"] == expected_booking


def test_missing_approval_request_id():

    result = booking_service.execute_approved_booking(
        approval_request_id="",
        performed_by="TEST_MANAGER",
    )

    assert result["success"] is False
    assert result["booking_created"] is False
    assert "Approval request ID" in result["message"]


def test_missing_performed_by():

    result = booking_service.execute_approved_booking(
        approval_request_id="APPROVAL-TEST",
        performed_by="",
    )

    assert result["success"] is False
    assert result["booking_created"] is False
    assert "Performed by" in result["message"]


def test_repository_validation_error(monkeypatch):

    def mock_create_booking(
        approval_request_id,
        performed_by,
    ):
        raise ValueError("Approval request is not approved.")

    monkeypatch.setattr(
        booking_service,
        "create_appointment_from_approval",
        mock_create_booking,
    )

    result = booking_service.execute_approved_booking(
        approval_request_id="APPROVAL-TEST",
        performed_by="TEST_MANAGER",
    )

    assert result["success"] is False
    assert result["booking_created"] is False
    assert "not approved" in result["message"]


def test_unexpected_repository_error(monkeypatch):

    def mock_create_booking(
        approval_request_id,
        performed_by,
    ):
        raise RuntimeError("Database unavailable.")

    monkeypatch.setattr(
        booking_service,
        "create_appointment_from_approval",
        mock_create_booking,
    )

    result = booking_service.execute_approved_booking(
        approval_request_id="APPROVAL-TEST",
        performed_by="TEST_MANAGER",
    )

    assert result["success"] is False
    assert result["booking_created"] is False
    assert "Unable to create the appointment" in result["message"]

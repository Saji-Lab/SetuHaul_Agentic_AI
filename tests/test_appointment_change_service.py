
from services import booking_service


def test_reschedule_success(monkeypatch):
    monkeypatch.setattr(
        booking_service,
        "reschedule_appointment_from_approval",
        lambda **kwargs: {
            "appointment_id": "APT-NEW",
            "previous_appointment_id": "APT1017",
            "booking_created": True,
        },
    )

    result = booking_service.execute_approved_reschedule(
        "APR-001",
        "OPS-001",
    )

    assert result["success"] is True
    assert result["booking_rescheduled"] is True
    assert result["data"]["booking_created"] is True


def test_reschedule_rejects_missing_approval():
    result = booking_service.execute_approved_reschedule(
        "",
        "OPS-001",
    )

    assert result["success"] is False


def test_reschedule_rejects_missing_performer():
    result = booking_service.execute_approved_reschedule(
        "APR-001",
        "",
    )

    assert result["success"] is False


def test_reschedule_rejects_repository_error(monkeypatch):
    def fail(**kwargs):
        raise ValueError("Approval request is not approved.")

    monkeypatch.setattr(
        booking_service,
        "reschedule_appointment_from_approval",
        fail,
    )

    result = booking_service.execute_approved_reschedule(
        "APR-001",
        "OPS-001",
    )

    assert result["success"] is False
    assert "not approved" in result["message"]


def test_cancellation_success(monkeypatch):
    monkeypatch.setattr(
        booking_service,
        "cancel_appointment_from_approval",
        lambda **kwargs: {
            "appointment_id": "APT1017",
            "booking_cancelled": True,
        },
    )

    result = booking_service.execute_approved_cancellation(
        "APR-002",
        "OPS-001",
    )

    assert result["success"] is True
    assert result["booking_cancelled"] is True


def test_cancellation_rejects_missing_approval():
    result = booking_service.execute_approved_cancellation(
        "",
        "OPS-001",
    )

    assert result["success"] is False


def test_cancellation_rejects_missing_performer():
    result = booking_service.execute_approved_cancellation(
        "APR-002",
        "",
    )

    assert result["success"] is False


def test_cancellation_rejects_repository_error(monkeypatch):
    def fail(**kwargs):
        raise ValueError("Appointment is not currently active.")

    monkeypatch.setattr(
        booking_service,
        "cancel_appointment_from_approval",
        fail,
    )

    result = booking_service.execute_approved_cancellation(
        "APR-002",
        "OPS-001",
    )

    assert result["success"] is False
    assert "not currently active" in result["message"]

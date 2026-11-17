
import pytest

from services import booking_service


def test_execute_approved_booking_success(monkeypatch):
    expected = {"appointment_id": "APT_TEST_01"}

    def mock_booking(**kwargs):
        assert kwargs["approval_request_id"] == "APR_TEST_01"
        assert kwargs["performed_by"] == "OPS001"
        return expected

    monkeypatch.setattr(
        booking_service,
        "create_appointment_from_approval",
        mock_booking,
    )

    result = booking_service.execute_approved_booking(
        " APR_TEST_01 ",
        " OPS001 ",
    )

    assert result["success"] is True
    assert result["booking_created"] is True
    assert result["data"] == expected


def test_execute_approved_reschedule_success(monkeypatch):
    expected = {"new_appointment_id": "APT_TEST_02"}

    monkeypatch.setattr(
        booking_service,
        "reschedule_appointment_from_approval",
        lambda **kwargs: expected,
    )

    result = booking_service.execute_approved_reschedule(
        "APR_TEST_02",
        "OPS001",
    )

    assert result["success"] is True
    assert result["booking_rescheduled"] is True
    assert result["data"] == expected


def test_execute_approved_cancellation_success(monkeypatch):
    expected = {"appointment_id": "APT_TEST_03"}

    monkeypatch.setattr(
        booking_service,
        "cancel_appointment_from_approval",
        lambda **kwargs: expected,
    )

    result = booking_service.execute_approved_cancellation(
        "APR_TEST_03",
        "OPS001",
    )

    assert result["success"] is True
    assert result["booking_cancelled"] is True
    assert result["data"] == expected


@pytest.mark.parametrize(
    "service_function",
    [
        booking_service.execute_approved_booking,
        booking_service.execute_approved_reschedule,
        booking_service.execute_approved_cancellation,
    ],
)
def test_booking_actions_reject_missing_approval_id(service_function):
    result = service_function("", "OPS001")

    assert result["success"] is False
    assert result["message"] == "Approval request ID is required."
    assert result["data"] is None


@pytest.mark.parametrize(
    "service_function",
    [
        booking_service.execute_approved_booking,
        booking_service.execute_approved_reschedule,
        booking_service.execute_approved_cancellation,
    ],
)
def test_booking_actions_reject_missing_performer(service_function):
    result = service_function("APR_TEST_01", "")

    assert result["success"] is False
    assert result["message"] == "Performed by is required."
    assert result["data"] is None


@pytest.mark.parametrize(
    "repository_name,service_function",
    [
        (
            "create_appointment_from_approval",
            booking_service.execute_approved_booking,
        ),
        (
            "reschedule_appointment_from_approval",
            booking_service.execute_approved_reschedule,
        ),
        (
            "cancel_appointment_from_approval",
            booking_service.execute_approved_cancellation,
        ),
    ],
)
def test_booking_actions_handle_business_errors(
    monkeypatch,
    repository_name,
    service_function,
):
    def mock_repository(**kwargs):
        raise ValueError("Approval is not valid.")

    monkeypatch.setattr(
        booking_service,
        repository_name,
        mock_repository,
    )

    result = service_function("APR_TEST_01", "OPS001")

    assert result["success"] is False
    assert result["message"] == "Approval is not valid."
    assert result["data"] is None


def test_booking_service_handles_unexpected_error(monkeypatch):
    def mock_booking(**kwargs):
        raise RuntimeError("Database unavailable")

    monkeypatch.setattr(
        booking_service,
        "create_appointment_from_approval",
        mock_booking,
    )

    result = booking_service.execute_approved_booking(
        "APR_TEST_01",
        "OPS001",
    )

    assert result["success"] is False
    assert result["message"].startswith("Unable to create")
    assert result["booking_created"] is False
    assert result["data"] is None

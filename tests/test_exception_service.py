
import pytest

from services import exception_service


def test_submit_driver_exception_success(monkeypatch):

    def mock_record_exception(**kwargs):
        return {
            "duplicate": False,
            "message": "Driver exception recorded successfully.",
            "data": {
                "exception_id": "EXC-TEST001",
                "driver_id": "DRV006",
                "shipment_id": "SHP1006",
                "exception_type": "BREAKDOWN",
            },
        }

    def mock_record_eta(**kwargs):
        return {
            "eta_update_id": "ETA-TEST001",
            "shipment_id": "SHP1006",
            "source_type": "DRIVER_DECLARED",
        }

    monkeypatch.setattr(
        exception_service,
        "record_driver_exception",
        mock_record_exception,
    )

    monkeypatch.setattr(
        exception_service,
        "record_eta_update",
        mock_record_eta,
    )

    result = exception_service.submit_driver_exception(
        driver_id="DRV006",
        thread_id="THR001",
        shipment_id="SHP1006",
        exception_type="BREAKDOWN",
        description="Truck breakdown near Jaipur.",
        declared_eta_ts="2026-08-04T12:00:00+05:30",
    )

    assert result["success"] is True
    assert result["exception_recorded"] is True
    assert result["eta_updated"] is True
    assert result["partial_success"] is False


def test_duplicate_exception_does_not_create_eta(monkeypatch):

    def mock_record_exception(**kwargs):
        return {
            "duplicate": True,
            "message": "Duplicate exception already exists.",
            "data": {
                "exception_id": "EXC-TEST001",
                "shipment_id": "SHP1006",
            },
        }

    def mock_record_eta(**kwargs):
        pytest.fail(
            "ETA update must not be created for a duplicate exception."
        )

    monkeypatch.setattr(
        exception_service,
        "record_driver_exception",
        mock_record_exception,
    )

    monkeypatch.setattr(
        exception_service,
        "record_eta_update",
        mock_record_eta,
    )

    result = exception_service.submit_driver_exception(
        driver_id="DRV006",
        thread_id="THR001",
        shipment_id="SHP1006",
        exception_type="TRAFFIC",
        description="Traffic delay.",
        declared_eta_ts="2026-08-04T12:00:00+05:30",
    )

    assert result["success"] is True
    assert result["duplicate"] is True
    assert result["eta_updated"] is False


def test_exception_without_eta(monkeypatch):

    def mock_record_exception(**kwargs):
        return {
            "duplicate": False,
            "message": "Driver exception recorded successfully.",
            "data": {
                "exception_id": "EXC-TEST002",
                "shipment_id": "SHP1006",
            },
        }

    def mock_record_eta(**kwargs):
        pytest.fail(
            "ETA update should not be called without a declared ETA."
        )

    monkeypatch.setattr(
        exception_service,
        "record_driver_exception",
        mock_record_exception,
    )

    monkeypatch.setattr(
        exception_service,
        "record_eta_update",
        mock_record_eta,
    )

    result = exception_service.submit_driver_exception(
        driver_id="DRV006",
        thread_id="THR001",
        shipment_id="SHP1006",
        exception_type="DOCK_UNAVAILABLE",
        description="Dock is unavailable.",
    )

    assert result["success"] is True
    assert result["exception_recorded"] is True
    assert result["eta_updated"] is False
    assert result["partial_success"] is False


def test_partial_success_when_eta_update_fails(monkeypatch):

    def mock_record_exception(**kwargs):
        return {
            "duplicate": False,
            "message": "Driver exception recorded successfully.",
            "data": {
                "exception_id": "EXC-TEST003",
                "shipment_id": "SHP1006",
            },
        }

    def mock_record_eta(**kwargs):
        raise RuntimeError("ETA database error")

    monkeypatch.setattr(
        exception_service,
        "record_driver_exception",
        mock_record_exception,
    )

    monkeypatch.setattr(
        exception_service,
        "record_eta_update",
        mock_record_eta,
    )

    result = exception_service.submit_driver_exception(
        driver_id="DRV006",
        thread_id="THR001",
        shipment_id="SHP1006",
        exception_type="BREAKDOWN",
        description="Truck breakdown.",
        declared_eta_ts="2026-08-04T12:00:00+05:30",
    )

    assert result["success"] is False
    assert result["exception_recorded"] is True
    assert result["eta_updated"] is False
    assert result["partial_success"] is True


def test_exception_validation_error(monkeypatch):

    def mock_record_exception(**kwargs):
        raise ValueError("Driver does not exist.")

    monkeypatch.setattr(
        exception_service,
        "record_driver_exception",
        mock_record_exception,
    )

    result = exception_service.submit_driver_exception(
        driver_id="DRV999",
        thread_id="THR001",
        shipment_id="SHP1006",
        exception_type="BREAKDOWN",
        description="Truck breakdown.",
    )

    assert result["success"] is False
    assert result["exception_recorded"] is False
    assert "Driver does not exist" in result["message"]


def test_fetch_exception_details_success(monkeypatch):

    def mock_get_exception(exception_id):
        return {
            "exception_id": exception_id,
            "shipment_id": "SHP1006",
            "exception_type": "BREAKDOWN",
        }

    monkeypatch.setattr(
        exception_service,
        "get_exception_by_id",
        mock_get_exception,
    )

    result = exception_service.fetch_exception_details(
        "EXC-TEST001"
    )

    assert result["success"] is True
    assert result["data"]["exception_id"] == "EXC-TEST001"


def test_fetch_exception_details_not_found(monkeypatch):

    monkeypatch.setattr(
        exception_service,
        "get_exception_by_id",
        lambda exception_id: None,
    )

    result = exception_service.fetch_exception_details(
        "EXC-MISSING"
    )

    assert result["success"] is False
    assert result["data"] is None


def test_fetch_shipment_exceptions_success(monkeypatch):

    def mock_get_exceptions(shipment_id):
        return [
            {
                "exception_id": "EXC-TEST001",
                "shipment_id": shipment_id,
            },
            {
                "exception_id": "EXC-TEST002",
                "shipment_id": shipment_id,
            },
        ]

    monkeypatch.setattr(
        exception_service,
        "get_exceptions_by_shipment",
        mock_get_exceptions,
    )

    result = exception_service.fetch_shipment_exceptions(
        "SHP1006"
    )

    assert result["success"] is True
    assert len(result["data"]) == 2


def test_fetch_shipment_exceptions_missing_id():

    result = exception_service.fetch_shipment_exceptions("")

    assert result["success"] is False
    assert result["data"] is None


@pytest.mark.parametrize(
    "exception_type, expected_reason",
    [
        ("TRAFFIC", "TRAFFIC"),
        ("BREAKDOWN", "BREAKDOWN"),
        ("WEATHER", "WEATHER"),
        ("DELAY", "OTHER"),
        ("EARLY_ARRIVAL", "OTHER"),
        ("DOCK_UNAVAILABLE", "OTHER"),
        ("UNKNOWN", "OTHER"),
    ],
)
def test_exception_type_maps_to_eta_reason(
    monkeypatch,
    exception_type,
    expected_reason,
):

    def mock_record_exception(**kwargs):
        return {
            "duplicate": False,
            "message": "Exception recorded.",
            "data": {
                "exception_id": "EXC-TEST",
            },
        }

    captured = {}

    def mock_record_eta(**kwargs):
        captured.update(kwargs)
        return {
            "eta_update_id": "ETA-TEST",
        }

    monkeypatch.setattr(
        exception_service,
        "record_driver_exception",
        mock_record_exception,
    )

    monkeypatch.setattr(
        exception_service,
        "record_eta_update",
        mock_record_eta,
    )

    exception_service.submit_driver_exception(
        driver_id="DRV006",
        thread_id="THR001",
        shipment_id="SHP1006",
        exception_type=exception_type,
        description="Test exception.",
        declared_eta_ts="2026-08-04T12:00:00+05:30",
    )

    assert captured["delay_reason_code"] == expected_reason

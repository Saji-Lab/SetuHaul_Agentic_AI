
import pytest

from services import eta_service


def test_submit_eta_update_success(monkeypatch):

    expected = {
        "eta_update_id": "ETA-TEST001",
        "shipment_id": "SHP1017",
    }

    monkeypatch.setattr(
        eta_service,
        "record_eta_update",
        lambda **kwargs: expected,
    )

    result = eta_service.submit_eta_update(
        shipment_id="SHP1017",
        source_type="DRIVER_DECLARED",
        declared_eta_ts="2026-08-04T14:00:00+05:30",
        reported_by_driver_id="DRV001",
    )

    assert result["success"] is True
    assert result["data"] == expected


def test_submit_eta_update_missing_shipment():

    result = eta_service.submit_eta_update(
        shipment_id="",
        source_type="DRIVER_DECLARED",
        declared_eta_ts="2026-08-04T14:00:00+05:30",
    )

    assert result["success"] is False
    assert result["data"] is None


def test_submit_eta_update_business_error(monkeypatch):

    def mock_repository(**kwargs):
        raise ValueError("Shipment does not exist.")

    monkeypatch.setattr(
        eta_service,
        "record_eta_update",
        mock_repository,
    )

    result = eta_service.submit_eta_update(
        shipment_id="SHP9999",
        source_type="WAREHOUSE_ESTIMATE",
        declared_eta_ts="2026-08-04T14:00:00+05:30",
    )

    assert result["success"] is False
    assert result["message"] == "Shipment does not exist."


def test_fetch_eta_history_success(monkeypatch):

    expected = [
        {"eta_update_id": "ETA-001"},
        {"eta_update_id": "ETA-002"},
    ]

    monkeypatch.setattr(
        eta_service,
        "get_eta_history",
        lambda shipment_id: expected,
    )

    result = eta_service.fetch_eta_history("SHP1017")

    assert result["success"] is True
    assert len(result["data"]) == 2


def test_fetch_eta_history_missing_shipment():

    result = eta_service.fetch_eta_history("")

    assert result["success"] is False
    assert result["data"] is None


def test_fetch_eta_history_unexpected_error(monkeypatch):

    def mock_repository(shipment_id):
        raise RuntimeError("Database unavailable")

    monkeypatch.setattr(
        eta_service,
        "get_eta_history",
        mock_repository,
    )

    result = eta_service.fetch_eta_history("SHP1017")

    assert result["success"] is False
    assert result["message"] == "Unable to retrieve ETA history."

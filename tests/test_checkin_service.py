
import pytest

from services import checkin_service


def test_submit_gate_checkin_success(monkeypatch):

    def mock_record_gate_checkin(**kwargs):
        return {
            "checkin_id": "CHK-TEST001",
            "shipment_id": "SHP1017",
            "facility_id": "FAC-JAI-01",
            "arrival_state": "ON_TIME",
            "queue_state": "NOT_QUEUED",
            "shipment_status": "AT_GATE",
        }

    monkeypatch.setattr(
        checkin_service,
        "record_gate_checkin",
        mock_record_gate_checkin,
    )

    result = checkin_service.submit_gate_checkin(
        shipment_id="SHP1017",
        facility_id="FAC-JAI-01",
        gate_in_ts="2026-08-04T12:00:00+05:30",
    )

    assert result["success"] is True
    assert result["data"]["shipment_id"] == "SHP1017"


def test_missing_shipment_id():

    result = checkin_service.submit_gate_checkin(
        shipment_id="",
        facility_id="FAC-JAI-01",
        gate_in_ts="2026-08-04T12:00:00+05:30",
    )

    assert result["success"] is False
    assert result["message"] == "Shipment ID is required."


def test_missing_facility_id():

    result = checkin_service.submit_gate_checkin(
        shipment_id="SHP1017",
        facility_id="",
        gate_in_ts="2026-08-04T12:00:00+05:30",
    )

    assert result["success"] is False
    assert result["message"] == "Facility ID is required."


def test_missing_gate_timestamp():

    result = checkin_service.submit_gate_checkin(
        shipment_id="SHP1017",
        facility_id="FAC-JAI-01",
        gate_in_ts="",
    )

    assert result["success"] is False
    assert result["message"] == "Gate-in timestamp is required."


def test_business_validation_error(monkeypatch):

    def mock_record_gate_checkin(**kwargs):
        raise ValueError("Shipment does not exist.")

    monkeypatch.setattr(
        checkin_service,
        "record_gate_checkin",
        mock_record_gate_checkin,
    )

    result = checkin_service.submit_gate_checkin(
        shipment_id="SHP9999",
        facility_id="FAC-JAI-01",
        gate_in_ts="2026-08-04T12:00:00+05:30",
    )

    assert result["success"] is False
    assert result["message"] == "Shipment does not exist."


def test_unexpected_error(monkeypatch):

    def mock_record_gate_checkin(**kwargs):
        raise RuntimeError("Database connection details")

    monkeypatch.setattr(
        checkin_service,
        "record_gate_checkin",
        mock_record_gate_checkin,
    )

    result = checkin_service.submit_gate_checkin(
        shipment_id="SHP1017",
        facility_id="FAC-JAI-01",
        gate_in_ts="2026-08-04T12:00:00+05:30",
    )

    assert result["success"] is False
    assert result["message"] == (
        "Unable to record gate check-in. Please try again."
    )

    assert "Database connection details" not in result["message"]

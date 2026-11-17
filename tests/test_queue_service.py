
from repositories import queue_repository
from services import queue_service


def test_submit_queue_entry_success(monkeypatch):

    def mock_add_shipment_to_queue(**kwargs):
        return {
            "shipment_id": "SHP1017",
            "facility_id": "FAC-JAI-01",
            "queue_state": "WAITING_LATE",
            "queue_position": 2,
            "shipment_status": "WAITING",
        }

    monkeypatch.setattr(
        queue_service,
        "add_shipment_to_queue",
        mock_add_shipment_to_queue,
    )

    result = queue_service.submit_queue_entry(
        shipment_id="SHP1017",
        queue_state="WAITING_LATE",
    )

    assert result["success"] is True
    assert result["data"]["queue_position"] == 2


def test_missing_shipment_id():

    result = queue_service.submit_queue_entry(
        shipment_id="",
        queue_state="WAITING_EARLY",
    )

    assert result["success"] is False
    assert result["message"] == "Shipment ID is required."


def test_missing_queue_state():

    result = queue_service.submit_queue_entry(
        shipment_id="SHP1017",
        queue_state="",
    )

    assert result["success"] is False
    assert result["message"] == "Queue state is required."


def test_invalid_queue_state(monkeypatch):

    def mock_add_shipment_to_queue(**kwargs):
        raise ValueError("Invalid queue state.")

    monkeypatch.setattr(
        queue_service,
        "add_shipment_to_queue",
        mock_add_shipment_to_queue,
    )

    result = queue_service.submit_queue_entry(
        shipment_id="SHP1017",
        queue_state="INVALID",
    )

    assert result["success"] is False
    assert result["message"] == "Invalid queue state."


def test_unexpected_queue_error(monkeypatch):

    def mock_add_shipment_to_queue(**kwargs):
        raise RuntimeError("Internal database details")

    monkeypatch.setattr(
        queue_service,
        "add_shipment_to_queue",
        mock_add_shipment_to_queue,
    )

    result = queue_service.submit_queue_entry(
        shipment_id="SHP1017",
        queue_state="WAITING_EARLY",
    )

    assert result["success"] is False
    assert "Internal database details" not in result["message"]


def test_fetch_facility_queue_success(monkeypatch):

    def mock_get_facility_queue(facility_id):
        return [
            {
                "shipment_id": "SHP1004",
                "facility_id": facility_id,
                "queue_state": "WAITING_LATE",
                "queue_position": 1,
            }
        ]

    monkeypatch.setattr(
        queue_service,
        "get_facility_queue",
        mock_get_facility_queue,
    )

    result = queue_service.fetch_facility_queue(
        "FAC-JAI-01"
    )

    assert result["success"] is True
    assert len(result["data"]) == 1


def test_missing_facility_id():

    result = queue_service.fetch_facility_queue("")

    assert result["success"] is False
    assert result["message"] == "Facility ID is required."


def test_fetch_queue_unexpected_error(monkeypatch):

    def mock_get_facility_queue(facility_id):
        raise RuntimeError("Database failure")

    monkeypatch.setattr(
        queue_service,
        "get_facility_queue",
        mock_get_facility_queue,
    )

    result = queue_service.fetch_facility_queue(
        "FAC-JAI-01"
    )

    assert result["success"] is False
    assert result["data"] is None

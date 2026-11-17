
from services import dock_service


def test_dock_assignment_success(monkeypatch):

    def mock_assign(**kwargs):
        return {
            "shipment_id": kwargs["shipment_id"],
            "dock_id": kwargs["dock_id"],
            "queue_state": "CALLED_TO_DOCK",
        }

    monkeypatch.setattr(
        dock_service,
        "assign_dock_to_shipment",
        mock_assign,
    )

    result = dock_service.execute_dock_assignment(
        "SHP1003",
        "DOCK-JAI-D1",
    )

    assert result["success"] is True
    assert result["data"]["queue_state"] == "CALLED_TO_DOCK"


def test_dock_assignment_requires_dock_id():

    result = dock_service.execute_dock_assignment(
        "SHP1003",
        "",
    )

    assert result["success"] is False
    assert result["message"] == "Dock ID is required."


def test_dock_in_success(monkeypatch):

    monkeypatch.setattr(
        dock_service,
        "record_dock_in",
        lambda **kwargs: {
            "shipment_id": kwargs["shipment_id"],
            "queue_state": "IN_DOCK",
        },
    )

    result = dock_service.execute_dock_in("SHP1003")

    assert result["success"] is True
    assert result["data"]["queue_state"] == "IN_DOCK"


def test_unloading_start_success(monkeypatch):

    monkeypatch.setattr(
        dock_service,
        "start_unloading",
        lambda **kwargs: {
            "shipment_id": kwargs["shipment_id"],
            "unload_start_ts": "2026-08-04T10:00:00+05:30",
        },
    )

    result = dock_service.execute_unloading_start("SHP1003")

    assert result["success"] is True
    assert result["data"]["unload_start_ts"] is not None


def test_unloading_completion_success(monkeypatch):

    monkeypatch.setattr(
        dock_service,
        "complete_unloading",
        lambda **kwargs: {
            "shipment_id": kwargs["shipment_id"],
            "dock_released": False,
        },
    )

    result = dock_service.execute_unloading_completion("SHP1003")

    assert result["success"] is True
    assert result["data"]["dock_released"] is False


def test_gate_out_success(monkeypatch):

    monkeypatch.setattr(
        dock_service,
        "record_gate_out",
        lambda **kwargs: {
            "shipment_id": kwargs["shipment_id"],
            "queue_state": "COMPLETED",
            "dock_released": True,
        },
    )

    result = dock_service.execute_gate_out("SHP1003")

    assert result["success"] is True
    assert result["data"]["dock_released"] is True


def test_missing_shipment_id():

    result = dock_service.execute_dock_in("")

    assert result["success"] is False
    assert result["message"] == "Shipment ID is required."


def test_business_validation_error(monkeypatch):

    def mock_dock_in(**kwargs):
        raise ValueError("Shipment must be called to a dock first.")

    monkeypatch.setattr(
        dock_service,
        "record_dock_in",
        mock_dock_in,
    )

    result = dock_service.execute_dock_in("SHP1003")

    assert result["success"] is False
    assert "must be called" in result["message"]


def test_unexpected_error_does_not_expose_details(monkeypatch):

    def mock_gate_out(**kwargs):
        raise RuntimeError("Internal database credentials")

    monkeypatch.setattr(
        dock_service,
        "record_gate_out",
        mock_gate_out,
    )

    result = dock_service.execute_gate_out("SHP1003")

    assert result["success"] is False
    assert "credentials" not in result["message"]

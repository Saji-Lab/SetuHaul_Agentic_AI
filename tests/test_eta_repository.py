
import pytest

from repositories.eta_repository import (
    record_eta_update,
    get_eta_history,
)


def test_record_driver_eta_update():
    result = record_eta_update(
        shipment_id="SHP1017",
        source_type="DRIVER_DECLARED",
        declared_eta_ts="2026-08-04T13:30:00+05:30",
        confidence_code="HIGH",
        reported_by_driver_id="DRV001",
        delay_reason_code="TRAFFIC",
        note="Updated arrival estimate.",
    )

    assert result["shipment_id"] == "SHP1017"
    assert result["source_type"] == "DRIVER_DECLARED"
    assert result["confidence_code"] == "HIGH"
    assert result["eta_update_id"]


def test_eta_history_preserves_multiple_updates():
    record_eta_update(
        shipment_id="SHP1017",
        source_type="DRIVER_DECLARED",
        declared_eta_ts="2026-08-04T14:00:00+05:30",
        confidence_code="MEDIUM",
        reported_by_driver_id="DRV001",
    )

    history = get_eta_history("SHP1017")

    assert len(history) >= 2
    assert all(
        item["shipment_id"] == "SHP1017"
        for item in history
    )


def test_invalid_shipment_rejected():
    with pytest.raises(ValueError, match="Shipment does not exist"):
        record_eta_update(
            shipment_id="SHP9999",
            source_type="WAREHOUSE_ESTIMATE",
            declared_eta_ts="2026-08-04T14:00:00+05:30",
        )


def test_driver_mismatch_rejected():
    with pytest.raises(ValueError, match="does not match"):
        record_eta_update(
            shipment_id="SHP1017",
            source_type="DRIVER_DECLARED",
            declared_eta_ts="2026-08-04T14:00:00+05:30",
            reported_by_driver_id="DRV002",
        )


def test_timezone_required():
    with pytest.raises(ValueError, match="timezone"):
        record_eta_update(
            shipment_id="SHP1017",
            source_type="WAREHOUSE_ESTIMATE",
            declared_eta_ts="2026-08-04T14:00:00",
        )


def test_invalid_confidence_rejected():
    with pytest.raises(ValueError, match="confidence"):
        record_eta_update(
            shipment_id="SHP1017",
            source_type="WAREHOUSE_ESTIMATE",
            declared_eta_ts="2026-08-04T14:00:00+05:30",
            confidence_code="VERY_HIGH",
        )

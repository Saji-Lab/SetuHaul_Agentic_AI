
from pydantic import ValidationError
from schemas.eta import ETAUpdate
from typing import Any, Literal

valid_eta: dict[str, Any] = {
    "eta_update_id": "ETA001",
    "shipment_id": "SHP1017",
    "source_type": "DRIVER_DECLARED",
    "reported_by_driver_id": "DRV001",
    "declared_eta_ts": "2026-08-04T12:45:00+05:30",
    "confidence_code": "LOW",
    "delay_reason_code": "TRAFFIC",
    "note": "Driver reported traffic delay.",
    "created_at": "2026-08-04T11:30:00+05:30"
}


def test_valid_eta():
    eta = ETAUpdate.model_validate(valid_eta)
    assert eta.shipment_id == "SHP1017"
    print("PASS: Valid ETA accepted.")


def test_invalid_source():
    data = valid_eta.copy()
    data["source_type"] = "GPS_TRACKING"

    try:
        ETAUpdate.model_validate(data)
        raise AssertionError("Invalid source was accepted.")
    except ValidationError:
        print("PASS: Invalid source rejected.")


def test_invalid_confidence():
    data = valid_eta.copy()
    data["confidence_code"] = "VERY_HIGH"

    try:
        ETAUpdate.model_validate(data)
        raise AssertionError("Invalid confidence was accepted.")
    except ValidationError:
        print("PASS: Invalid confidence rejected.")


def test_invalid_delay_reason():
    data = valid_eta.copy()
    data["delay_reason_code"] = "ENGINE_FAILURE"

    try:
        ETAUpdate.model_validate(data)
        raise AssertionError("Invalid delay reason was accepted.")
    except ValidationError:
        print("PASS: Invalid delay reason rejected.")


def test_missing_eta_timestamp():
    data = valid_eta.copy()
    del data["declared_eta_ts"]

    try:
        timestamp = ETAUpdate.model_validate(data)
        raise AssertionError("Missing ETA timestamp was accepted.")
    except ValidationError:
        print("PASS: Missing ETA timestamp rejected.")


def test_optional_fields():
    data = valid_eta.copy()
    data["reported_by_driver_id"] = None
    data["delay_reason_code"] = None

    eta = ETAUpdate(**data)
    assert eta.reported_by_driver_id is None
    assert eta.delay_reason_code is None
    print("PASS: Optional fields accepted.")


if __name__ == "__main__":
    test_valid_eta()
    test_invalid_source()
    test_invalid_confidence()
    test_invalid_delay_reason()
    test_missing_eta_timestamp()
    test_optional_fields()

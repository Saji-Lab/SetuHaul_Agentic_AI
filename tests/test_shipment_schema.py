
from pydantic import ValidationError
from schemas.shipment import Shipment


valid_shipment = {
    "shipment_id": "SHP1017",
    "order_reference": "ORD-260804-017",
    "carrier_id": "CAR001",
    "driver_id": "DRV001",
    "vehicle_id": "VEH001",
    "destination_facility_id": "FAC-JAI-01",
    "origin_name": "Neemrana Plant",
    "origin_city": "Neemrana",
    "customer_name": "RajRetail Distribution",
    "product_category": "FMCG",
    "load_weight_kg": 11500,
    "pallet_count": 20,
    "expected_unload_min": 50,
    "required_dock_type": "STANDARD",
    "temperature_control_required": False,
    "priority_code": "LOW",
    "current_status": "IN_TRANSIT",
    "planned_departure_ts": "2026-08-04T04:30:00+05:30",
    "actual_departure_ts": "2026-08-04T04:45:00+05:30",
    "original_eta_ts": "2026-08-04T07:50:00+05:30",
    "latest_eta_ts": "2026-08-04T07:35:00+05:30"
}


def test_valid_shipment():
    shipment = Shipment(**valid_shipment)
    assert shipment.shipment_id == "SHP1017"
    print("PASS: Valid shipment accepted.")


def test_invalid_weight():
    data = valid_shipment.copy()
    data["load_weight_kg"] = -100

    try:
        Shipment(**data)
        raise AssertionError("Negative weight was accepted.")
    except ValidationError:
        print("PASS: Negative weight rejected.")


def test_invalid_pallet_count():
    data = valid_shipment.copy()
    data["pallet_count"] = -1

    try:
        Shipment(**data)
        raise AssertionError("Negative pallet count was accepted.")
    except ValidationError:
        print("PASS: Negative pallet count rejected.")


def test_invalid_priority():
    data = valid_shipment.copy()
    data["priority_code"] = "MEDIUM"

    try:
        Shipment(**data)
        raise AssertionError("Invalid priority was accepted.")
    except ValidationError:
        print("PASS: Invalid priority rejected.")


def test_invalid_temperature_dock():
    data = valid_shipment.copy()
    data["temperature_control_required"] = True
    data["required_dock_type"] = "STANDARD"

    try:
        Shipment(**data)
        raise AssertionError("Incompatible dock was accepted.")
    except ValidationError:
        print("PASS: Temperature/dock mismatch rejected.")


def test_eta_before_departure():
    data = valid_shipment.copy()
    data["original_eta_ts"] = "2026-08-04T04:30:00+05:30"

    try:
        Shipment(**data)
        raise AssertionError("ETA before departure was accepted.")
    except ValidationError:
        print("PASS: ETA before departure rejected.")


if __name__ == "__main__":
    test_valid_shipment()
    test_invalid_weight()
    test_invalid_pallet_count()
    test_invalid_priority()
    test_invalid_temperature_dock()
    test_eta_before_departure()

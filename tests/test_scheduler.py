
from services.shipment_service import fetch_shipment_details
from services.operations_service import (
    fetch_latest_eta,
    fetch_facility_slots,
    fetch_dock_events
)
from services.master_data_service import (
    fetch_vehicles,
    fetch_facilities,
    fetch_facility_rules
)
from scheduling.scheduler import recommend_slots


def get_data(result, description):
    assert result["success"], result["message"]
    return result["data"]


def test_scheduler():

    # 1. Retrieve shipment
    shipment = get_data(
        fetch_shipment_details("SHP1017"),
        "Shipment retrieval"
    )

    facility_id = shipment["destination_facility_id"]
    vehicle_id = shipment["vehicle_id"]

    # 2. Retrieve effective ETA
    eta = get_data(
        fetch_latest_eta("SHP1017"),
        "ETA retrieval"
    )

    # 3. Retrieve facility slots
    slots = get_data(
        fetch_facility_slots(facility_id),
        "Slot retrieval"
    )

    # 4. Retrieve assigned vehicle
    vehicles = get_data(
        fetch_vehicles(),
        "Vehicle retrieval"
    )

    vehicle = next(
        item for item in vehicles
        if item["vehicle_id"] == vehicle_id
    )

    # 5. Retrieve facility details
    facilities = get_data(
        fetch_facilities(),
        "Facility retrieval"
    )

    facility = next(
        item for item in facilities
        if item["facility_id"] == facility_id
    )

    # 6. Retrieve facility rules
    all_rules = get_data(
        fetch_facility_rules(),
        "Facility rules retrieval"
    )

    facility_rules = [
        rule for rule in all_rules
        if rule["facility_id"] == facility_id
    ]

    # 7. Retrieve dock events
    dock_events = get_data(
        fetch_dock_events(facility_id),
        "Dock event retrieval"
    )

    # 8. Run deterministic scheduler
    result = recommend_slots(
        shipment=shipment,
        eta=eta,
        slots=slots,
        vehicle=vehicle,
        earliest_start_ts="2026-08-04T13:00:00+05:30",
        limit=5,
        facility=facility,
        facility_rules=facility_rules,
        dock_events=dock_events
    )

    assert result["success"] is True
    assert result["booking_created"] is False
    assert result["shipment_id"] == "SHP1017"

    print("\nScheduling result:")
    print(result["message"])

    print("\nRecommendations:")
    for item in result["recommendations"]:
        print(item)

    print("\nRejection counts:")
    print(result["rejection_counts"])

    print("\nWarnings:")
    print(result["warnings"])


if __name__ == "__main__":
    test_scheduler()

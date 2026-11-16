
from services.operations_service import (
    fetch_latest_eta,
    fetch_current_appointment,
    fetch_facility_slots,
    fetch_dock_events,
    fetch_shipment_checkin,
    fetch_facility_queue,
    fetch_inbound_state,
    fetch_inbound_shipments_by_facility
)


def test_operations_services():

    tests = {
        "Latest ETA": lambda: fetch_latest_eta("SHP1017"),
        "Current appointment": lambda: fetch_current_appointment("SHP1017"),
        "Facility slots": lambda: fetch_facility_slots("FAC-JAI-01"),
        "Dock events": lambda: fetch_dock_events("FAC-JAI-01"),
        "Shipment check-in": lambda: fetch_shipment_checkin("SHP1005"),
        "Facility queue": lambda: fetch_facility_queue("FAC-JAI-01"),
        "Inbound state": lambda: fetch_inbound_state("SHP1017")
    }

    for name, execute in tests.items():

        result = execute()

        assert result["success"] is True, result["message"]

        print(f"PASS: {name}")

    print("\nAll operational service tests passed.")


if __name__ == "__main__":
    test_operations_services()

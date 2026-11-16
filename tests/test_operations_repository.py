
from repositories.operations_repository import (
    get_latest_eta,
    get_current_appointment,
    get_slots_by_facility,
    get_dock_events_by_facility,
    get_checkin_by_shipment,
    get_facility_queue,
    get_inbound_operational_state
)


def test_operations_repository():

    eta = get_latest_eta("SHP1017")
    assert eta is not None
    print("PASS: Latest ETA retrieved:", eta["effective_eta_ts"])

    appointment = get_current_appointment("SHP1017")
    assert appointment is not None
    print("PASS: Current appointment retrieved:", appointment["appointment_id"])

    slots = get_slots_by_facility("FAC-JAI-01")
    assert len(slots) > 0
    print("PASS: Facility slots retrieved:", len(slots))

    events = get_dock_events_by_facility("FAC-JAI-01")
    assert len(events) > 0
    print("PASS: Dock events retrieved:", len(events))

    checkin = get_checkin_by_shipment("SHP1005")
    assert checkin is not None
    print("PASS: Shipment check-in retrieved:", checkin["checkin_id"])

    queue = get_facility_queue("FAC-JAI-01")
    assert isinstance(queue, list)
    print("PASS: Facility queue retrieved:", len(queue))

    state = get_inbound_operational_state("SHP1017")
    assert state is not None
    print("PASS: Inbound operational state retrieved.")

    print("\nAll operational repository tests passed.")


if __name__ == "__main__":
    test_operations_repository()

from repositories.operations_repository import (
    get_inbound_shipments_by_facility
)


def test_get_inbound_shipments_by_facility():

    shipments = get_inbound_shipments_by_facility(
        "FAC-JAI-01"
    )

    assert isinstance(shipments, list)

    print("\nJaipur inbound shipments:")
    print("Total:", len(shipments))

    for shipment in shipments:
        print(
            shipment["shipment_id"],
            shipment["current_status"],
            shipment["priority_code"],
            shipment["effective_eta_ts"],
            shipment["capacity_kg"]
        )


if __name__ == "__main__":
    test_get_inbound_shipments_by_facility()


import pytest

from scheduling.fleet_scheduler import recommend_fleet_slots
from services.operations_service import (
    fetch_inbound_shipments_by_facility,
    fetch_facility_slots,
    fetch_dock_events,
)
from services.master_data_service import (
    fetch_facilities,
    fetch_facility_rules,
)


FACILITY_ID = "FAC-JAI-01"


def _get_data(result):
    assert result["success"] is True
    return result["data"]


@pytest.fixture
def fleet_test_data():

    facilities = _get_data(fetch_facilities())
    facility_rules = _get_data(fetch_facility_rules())

    facility = next(
        item for item in facilities
        if item["facility_id"] == FACILITY_ID
    )

    # Only pass rules belonging to this facility.
    facility_rules = [
        rule for rule in facility_rules
        if rule["facility_id"] == FACILITY_ID
    ]

    inbound_shipments = _get_data(
        fetch_inbound_shipments_by_facility(FACILITY_ID)
    )

    slots = _get_data(fetch_facility_slots(FACILITY_ID))

    dock_events = _get_data(fetch_dock_events(FACILITY_ID))

    return {
        "facility": facility,
        "facility_rules": facility_rules,
        "inbound_shipments": inbound_shipments,
        "slots": slots,
        "dock_events": dock_events,
    }


def test_fleet_scheduler_returns_valid_result(fleet_test_data):

    result = recommend_fleet_slots(
        facility_id=FACILITY_ID,
        **fleet_test_data,
    )

    assert result["success"] is True
    assert result["facility_id"] == FACILITY_ID
    assert "recommendations" in result
    assert "skipped_shipments" in result
    assert "unallocated_shipments" in result
    assert result["booking_created"] is False


def test_fleet_scheduler_does_not_duplicate_slots(fleet_test_data):

    result = recommend_fleet_slots(
        facility_id=FACILITY_ID,
        **fleet_test_data,
    )

    allocated_slot_ids = [
        item["slot_recommendation"]["slot_id"]
        for item in result["recommendations"]
    ]

    assert len(allocated_slot_ids) == len(set(allocated_slot_ids))


def test_existing_appointments_are_preserved(fleet_test_data):

    result = recommend_fleet_slots(
        facility_id=FACILITY_ID,
        **fleet_test_data,
    )

    skipped_ids = {
        item["shipment_id"]
        for item in result["skipped_shipments"]
    }

    for shipment in fleet_test_data["inbound_shipments"]:
        if shipment.get("appointment_id"):
            assert shipment["shipment_id"] in skipped_ids


def test_fleet_scheduler_never_creates_bookings(fleet_test_data):

    result = recommend_fleet_slots(
        facility_id=FACILITY_ID,
        **fleet_test_data,
    )

    assert result["booking_created"] is False

    for recommendation in result["recommendations"]:
        assert recommendation["booking_created"] is False
        assert recommendation["provisional_allocation"] is True


def test_empty_facility_id_is_rejected(fleet_test_data):

    with pytest.raises(ValueError):
        recommend_fleet_slots(
            facility_id="",
            **fleet_test_data,
        )


def test_invalid_limit_is_rejected(fleet_test_data):

    with pytest.raises(ValueError):
        recommend_fleet_slots(
            facility_id=FACILITY_ID,
            limit_per_shipment=0,
            **fleet_test_data,
        )

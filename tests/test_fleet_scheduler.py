from scheduling.fleet_scheduler import recommend_fleet_slots
from datetime import datetime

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


def _yard_shipment(
    shipment_id,
    queue_position,
    priority="NORMAL",
    weight=7000,
    required_dock_type="STANDARD",
    temperature_control_required=0,
):
    return {
        "shipment_id": shipment_id,
        "destination_facility_id": FACILITY_ID,
        "current_status": "WAITING",
        "priority_code": priority,
        "effective_eta_ts": "2026-08-04T09:00:00+05:30",
        "eta_confidence": "HIGH",
        "appointment_id": f"APT-{shipment_id}",
        "queue_state": "WAITING_EARLY",
        "queue_position": queue_position,
        "gate_in_ts": "2026-08-04T08:00:00+05:30",
        "load_weight_kg": weight,
        "required_dock_type": required_dock_type,
        "temperature_control_required": temperature_control_required,
        "expected_unload_min": 45,
        "capacity_kg": 30000,
        "refrigeration_capable": 1,
    }


def _yard_dock(
    dock_id="DOCK-D1",
    dock_code="D1",
    dock_type="STANDARD",
    max_weight=30000,
    refrigerated=0,
):
    return {
        "slot_id": f"SLOT-{dock_code}",
        "dock_id": dock_id,
        "facility_id": FACILITY_ID,
        "dock_code": dock_code,
        "dock_status": "ACTIVE",
        "dock_type": dock_type,
        "supports_refrigerated": refrigerated,
        "max_vehicle_weight_kg": max_weight,
        "availability_status": "AVAILABLE",
        "slot_start_ts": "2026-11-18T21:00:00+05:30",
        "slot_end_ts": "2026-11-18T22:00:00+05:30",
    }


def test_actual_dock_code_fallback_reserves_physical_dock():
    # Backward compatibility for callers whose operational view does not
    # yet include actual_dock_id. The repository patch adds the canonical ID.
    from scheduling.fleet_scheduler import _get_occupied_dock_ids

    shipments = [{
        "shipment_id": "SHP-IN-DOCK",
        "current_status": "IN_DOCK",
        "actual_dock_code": "D1",
    }]
    slots = [_yard_dock(dock_id="DOCK-D1", dock_code="D1")]

    assert _get_occupied_dock_ids(shipments, slots) == {"DOCK-D1"}


def test_yard_allocation_excludes_dock_with_overlapping_breakdown():
    from scheduling.fleet_scheduler import _recommend_yard_docks

    shipment = _yard_shipment("SHP-YARD", 1)
    dock = _yard_dock()
    events = [{
        "dock_id": "DOCK-D1",
        "event_type": "BREAKDOWN",
        "event_start_ts": "2026-11-18T20:30:00+05:30",
        "event_end_ts": "2026-11-18T22:00:00+05:30",
        "reason": "Hydraulic issue",
    }]

    recommendations, unallocated = _recommend_yard_docks(
        inbound_shipments=[shipment],
        slots=[dock],
        facility_rules=[],
        occupied_dock_ids=set(),
        dock_events=events,
        planning_time=datetime.fromisoformat("2026-11-18T21:00:00+05:30"),
    )

    assert recommendations == []
    assert unallocated[0]["shipment_id"] == "SHP-YARD"


def test_yard_allocation_respects_heavy_facility_rule():
    from scheduling.fleet_scheduler import _recommend_yard_docks

    shipment = _yard_shipment(
        "SHP-HEAVY",
        1,
        weight=26000,
        required_dock_type="ANY",
    )
    standard_dock = _yard_dock(
        dock_id="DOCK-D1",
        dock_code="D1",
        dock_type="STANDARD",
    )

    recommendations, unallocated = _recommend_yard_docks(
        inbound_shipments=[shipment],
        slots=[standard_dock],
        facility_rules=[{
            "rule_type": "HEAVY_DOCK_REQUIRED_KG",
            "rule_value": "25000",
            "active_flag": 1,
        }],
        occupied_dock_ids=set(),
        dock_events=[],
        planning_time=datetime.fromisoformat("2026-11-18T21:00:00+05:30"),
    )

    assert recommendations == []
    assert unallocated


def test_critical_priority_override_is_proposed_not_executed():
    from scheduling.fleet_scheduler import recommend_fleet_slots

    critical = _yard_shipment("SHP-CRIT", 3, priority="CRITICAL")
    first = _yard_shipment("SHP-FIRST", 1, priority="LOW")
    second = _yard_shipment("SHP-SECOND", 2, priority="NORMAL")
    docks = [
        _yard_dock("DOCK-D1", "D1"),
        _yard_dock("DOCK-D2", "D2"),
        _yard_dock("DOCK-D3", "D3"),
    ]

    result = recommend_fleet_slots(
        facility_id=FACILITY_ID,
        inbound_shipments=[first, second, critical],
        slots=docks,
        facility={"facility_id": FACILITY_ID},
        facility_rules=[],
        dock_events=[],
        planning_time=datetime.fromisoformat("2026-11-18T21:00:00+05:30"),
    )

    assert [item["shipment_id"] for item in result["yard_recommendations"]] == [
        "SHP-FIRST", "SHP-SECOND", "SHP-CRIT"
    ]
    assert result["priority_override_proposals"]
    proposal = result["priority_override_proposals"][0]
    assert proposal["shipment_id"] == "SHP-CRIT"
    assert proposal["approval_required"] is True
    assert proposal["execution_allowed"] is False
    assert result["booking_created"] is False
    assert result["dock_assignment_executed"] is False


def test_capacity_reduction_is_flagged_for_manual_review():
    from scheduling.fleet_scheduler import _recommend_yard_docks

    shipment = _yard_shipment("SHP-CAP", 1)
    dock = _yard_dock()
    events = [{
        "dock_id": "DOCK-D1",
        "event_type": "CAPACITY_REDUCTION",
        "event_start_ts": "2026-11-18T20:30:00+05:30",
        "event_end_ts": None,
        "reason": "Temporary capacity restriction",
    }]

    recommendations, _ = _recommend_yard_docks(
        inbound_shipments=[shipment],
        slots=[dock],
        facility_rules=[],
        occupied_dock_ids=set(),
        dock_events=events,
        planning_time=datetime.fromisoformat("2026-11-18T21:00:00+05:30"),
    )

    assert len(recommendations) == 1
    assert recommendations[0]["manual_capacity_review_required"] is True
    assert recommendations[0]["requires_operations_approval"] is True


def test_fleet_scheduler_excludes_slots_before_planning_time(fleet_test_data):

    planning_time = datetime.fromisoformat(
        "2026-11-21T18:00:00+05:30"
    )

    result = recommend_fleet_slots(
        facility_id=FACILITY_ID,
        planning_time=planning_time,
        **fleet_test_data,
    )

    assert result["success"] is True

    for recommendation in result["recommendations"]:
        slot_start = datetime.fromisoformat(
            recommendation["slot_recommendation"]["slot_start_ts"]
        )

        assert slot_start >= planning_time

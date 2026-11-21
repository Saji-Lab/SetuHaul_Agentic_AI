import logging

from datetime import datetime, timedelta

from typing import Any

from scheduling.scheduler import (

    recommend_slots,

    _is_compatible,

    _get_dock_event_conflicts,

)

from schemas.approval import ApprovalContext

from services.decision_policy import evaluate_decision

logger = logging.getLogger(__name__)

PRIORITY_ORDER = {"CRITICAL": 1, "HIGH": 2, "NORMAL": 3, "LOW": 4}

NEW_ALLOCATION_STATUSES = {"PLANNED", "ASSIGNED", "IN_TRANSIT"}

YARD_ALLOCATION_STATUSES = {"AT_GATE", "WAITING"}

DOCK_OCCUPYING_QUEUE_STATES = {"CALLED_TO_DOCK", "IN_DOCK"}

def _parse_eta(value: str | datetime) -> datetime:

    """Parse a timezone-aware ISO timestamp or datetime."""

    try:

        result = value if isinstance(value, datetime) else datetime.fromisoformat(value)

    except (TypeError, ValueError) as error:

        raise ValueError("Timestamp must be valid ISO-8601.") from error

    if result.tzinfo is None or result.utcoffset() is None:

        raise ValueError("Timestamp must include timezone information.")

    return result

def _dock_id_for_shipment(

    shipment: dict[str, Any],

    dock_by_code: dict[str, str],

) -> str | None:

    """Resolve the physical dock ID, supporting older view output."""

    dock_id = shipment.get("actual_dock_id")

    if dock_id:

        return dock_id

    dock_code = shipment.get("actual_dock_code")

    return dock_by_code.get(dock_code) if dock_code else None

def _get_occupied_dock_ids(

    inbound_shipments: list[dict[str, Any]],

    slots: list[dict[str, Any]],

) -> set[str]:

    """Find docks already called/reserved or physically occupied."""

    dock_by_code: dict[str, str] = {

        slot["dock_code"]: slot["dock_id"]

        for slot in slots

        if slot.get("dock_code") and slot.get("dock_id")

    }

    occupied = set()

    for shipment in inbound_shipments:

        queue_state = shipment.get("queue_state")

        status = shipment.get("current_status")

        if status == "IN_DOCK" or queue_state in DOCK_OCCUPYING_QUEUE_STATES:

            dock_id = _dock_id_for_shipment(shipment, dock_by_code)

            if dock_id:

                occupied.add(dock_id)

    return occupied

def _build_dock_inventory(

    slots: list[dict[str, Any]],

    occupied_dock_ids: set[str],

) -> dict[str, dict[str, Any]]:

    """Create one physical-dock record from repeated appointment slots."""

    docks: dict[str, dict[str, Any]] = {}

    for slot in slots:

        dock_id = slot.get("dock_id")

        if not dock_id or dock_id in occupied_dock_ids:

            continue

        if slot.get("dock_status") not in (None, "ACTIVE"):

            continue

        # Dock metadata is repeated across slots; the first record is enough.
        docks.setdefault(dock_id, dict(slot))

    return docks

def _yard_dock_event_check(

    dock: dict[str, Any],

    dock_events: list[dict[str, Any]],

    planning_start: datetime,

    expected_unload_min: int,

) -> tuple[bool, list[str], bool]:

    """

    Check events over the estimated physical occupation window.

    Returns (blocked, warnings, manual_review_required).

    Capacity-reduction events have no numeric reduction in the supplied

    schema, so they are warnings requiring manual validation.

    """

    synthetic_slot = {

        "dock_id": dock["dock_id"],

        "slot_start_ts": planning_start.isoformat(),

        "slot_end_ts": (

            planning_start + timedelta(minutes=expected_unload_min)

        ).isoformat(),

    }

    blocked, warnings = _get_dock_event_conflicts(

        synthetic_slot,

        dock_events,

    )

    manual_review = any("Capacity reduction" in warning for warning in warnings)

    return blocked, warnings, manual_review

def _find_compatible_yard_dock(

    shipment: dict[str, Any],

    available_docks: dict[str, dict[str, Any]],

    facility_rules: list[dict[str, Any]],

    dock_events: list[dict[str, Any]],

    planning_start: datetime,

) -> tuple[dict[str, Any] | None, list[str], bool, str | None]:

    """Find the first compatible and operational dock for a yard truck."""

    vehicle = {

        "capacity_kg": shipment["capacity_kg"],

        "refrigeration_capable": shipment["refrigeration_capable"],

    }

    unload_minutes = int(shipment["expected_unload_min"])

    if unload_minutes <= 0:

        return None, [], False, "Expected unload duration must be positive."

    saw_compatible_dock = False

    for dock in available_docks.values():

        if not _is_compatible(

            shipment=shipment,

            slot=dock,

            vehicle=vehicle,

            facility_rules=facility_rules,

        ):

            continue

        saw_compatible_dock = True

        blocked, warnings, manual_review = _yard_dock_event_check(

            dock=dock,

            dock_events=dock_events,

            planning_start=planning_start,

            expected_unload_min=unload_minutes,

        )

        if blocked:

            continue

        return dock, warnings, manual_review, None

    if saw_compatible_dock:

        return None, [], False, "Compatible docks are blocked by operational events."

    return None, [], False, (

        "No compatible physical dock is available under facility, "

        "vehicle and equipment constraints."

    )

def _recommend_yard_docks(

    inbound_shipments: list[dict[str, Any]],

    slots: list[dict[str, Any]],

    facility_rules: list[dict[str, Any]],

    occupied_dock_ids: set[str],

    dock_events: list[dict[str, Any]] | None = None,

    planning_time: datetime | None = None,

) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:

    """Generate provisional FIFO physical-dock recommendations."""

    dock_events = dock_events or []

    planning_start = planning_time or datetime.now().astimezone()

    planning_start = _parse_eta(planning_start)

    available_docks = _build_dock_inventory(slots, occupied_dock_ids)

    yard_shipments = [

        shipment for shipment in inbound_shipments

        if shipment.get("current_status") in YARD_ALLOCATION_STATUSES

    ]

    yard_shipments.sort(

        key=lambda shipment: (

            shipment.get("queue_position") is None,

            shipment.get("queue_position")

            if shipment.get("queue_position") is not None else 999999,

            shipment.get("gate_in_ts") or "",

        )

    )

    recommendations: list[dict[str, Any]] = []

    unallocated: list[dict[str, Any]] = []

    for shipment in yard_shipments:

        shipment_id = shipment["shipment_id"]

        dock, warnings, manual_review, reason = _find_compatible_yard_dock(

            shipment=shipment,

            available_docks=available_docks,

            facility_rules=facility_rules,

            dock_events=dock_events,

            planning_start=planning_start,

        )

        if dock is None:

            unallocated.append({

                "shipment_id": shipment_id,

                "reason": reason or "No eligible dock is currently available.",

            })

            continue

        unload_end = planning_start + timedelta(

            minutes=int(shipment["expected_unload_min"])

        )

        recommendations.append({

            "shipment_id": shipment_id,

            "priority_code": shipment.get("priority_code"),

            "current_status": shipment.get("current_status"),

            "queue_position": shipment.get("queue_position"),

            "queue_state": shipment.get("queue_state"),

            "dock_recommendation": {

                "dock_id": dock["dock_id"],

                "dock_code": dock.get("dock_code"),

                "dock_type": dock.get("dock_type"),

            },

            "estimated_dock_start_ts": planning_start.isoformat(),

            "estimated_dock_release_ts": unload_end.isoformat(),

            "warnings": warnings,

            "manual_capacity_review_required": manual_review,

            "requires_operations_approval": True,

            "provisional_allocation": True,

            "booking_created": False,

            "dock_assignment_executed": False,

        })

        # A physical dock is assigned to at most one yard truck in this
        # planning pass. The real dock service revalidates before execution.
        del available_docks[dock["dock_id"]]

    return recommendations, unallocated

def _build_critical_override_proposals(
    inbound_shipments: list[dict[str, Any]],
    slots: list[dict[str, Any]],
    facility_rules: list[dict[str, Any]],
    occupied_dock_ids: set[str],
    dock_events: list[dict[str, Any]],
    yard_recommendations: list[dict[str, Any]],
    planning_time: datetime,
) -> list[dict[str, Any]]:
    """
    Propose, but do not execute, a CRITICAL queue override.

    Baseline FIFO yard recommendations remain unchanged. A proposal may
    reuse a dock assigned to a non-critical shipment only as an explicit
    alternative plan, identifying the shipment that would be displaced.
    Docks assigned to another CRITICAL shipment are never reused.
    """
    waiting = [
        shipment
        for shipment in inbound_shipments
        if shipment.get("current_status") in YARD_ALLOCATION_STATUSES
    ]
    if not waiting:
        return []

    noncritical_positions: list[int] = [
        shipment["queue_position"]
        for shipment in waiting
        if shipment.get("priority_code") != "CRITICAL"
        and isinstance(shipment.get("queue_position"), int)
    ]
    if not noncritical_positions:
        return []

    first_noncritical_position = min(noncritical_positions)

    # Map baseline yard dock allocations so any alternative that reuses one
    # can explicitly identify the non-critical shipment it would displace.
    baseline_allocation_by_dock: dict[str, dict[str, Any]] = {}
    for item in yard_recommendations:
        dock_recommendation = item.get("dock_recommendation") or {}
        baseline_dock_id = dock_recommendation.get("dock_id")
        if isinstance(baseline_dock_id, str):
            baseline_allocation_by_dock[baseline_dock_id] = item

    docks = _build_dock_inventory(slots, occupied_dock_ids)

    # Prefer genuinely unallocated docks. If none are suitable, a dock
    # assigned to a non-critical baseline yard truck can be proposed as an
    # alternative, but a dock assigned to another CRITICAL truck is excluded.
    unallocated_docks: dict[str, dict[str, Any]] = {}
    displaceable_docks: dict[str, dict[str, Any]] = {}

    for dock_id, dock in docks.items():
        baseline_item = baseline_allocation_by_dock.get(dock_id)
        if baseline_item is None:
            unallocated_docks[dock_id] = dock
            continue

        baseline_shipment_id = baseline_item.get("shipment_id")
        baseline_shipment = next(
            (
                shipment
                for shipment in waiting
                if shipment.get("shipment_id") == baseline_shipment_id
            ),
            None,
        )
        if baseline_shipment is not None and baseline_shipment.get("priority_code") != "CRITICAL":
            displaceable_docks[dock_id] = dock

    candidate_docks = {**unallocated_docks, **displaceable_docks}
    proposals: list[dict[str, Any]] = []

    critical_shipments = sorted(
        (
            shipment
            for shipment in waiting
            if shipment.get("priority_code") == "CRITICAL"
            and isinstance(shipment.get("queue_position"), int)
            and shipment["queue_position"] > first_noncritical_position
        ),
        key=lambda shipment: shipment["queue_position"],
    )

    for shipment in critical_shipments:
        position = shipment["queue_position"]

        dock, warnings, manual_review, reason = _find_compatible_yard_dock(
            shipment=shipment,
            available_docks=candidate_docks,
            facility_rules=facility_rules,
            dock_events=dock_events,
            planning_start=planning_time,
        )

        if dock is None:
            proposals.append({
                "shipment_id": shipment["shipment_id"],
                "priority_code": "CRITICAL",
                "requested_action": "PRIORITY_QUEUE_OVERRIDE",
                "decision": "NOT_FEASIBLE",
                "reason": reason,
                "approval_required": False,
                "execution_allowed": False,
                "alternative_allocation_only": True,
            })
            continue

        proposed_dock_id = dock["dock_id"]
        baseline_item = baseline_allocation_by_dock.get(proposed_dock_id)
        displaced_shipment_id = (
            baseline_item.get("shipment_id") if baseline_item else None
        )

        ahead_shipments = [
            item["shipment_id"]
            for item in waiting
            if isinstance(item.get("queue_position"), int)
            and item["queue_position"] < position
            and item.get("priority_code") != "CRITICAL"
        ]

        proposal = {
            "shipment_id": shipment["shipment_id"],
            "priority_code": "CRITICAL",
            "requested_action": "PRIORITY_QUEUE_OVERRIDE",
            "proposed_dock": {
                "dock_id": proposed_dock_id,
                "dock_code": dock.get("dock_code"),
                "dock_type": dock.get("dock_type"),
            },
            "would_precede_shipments": ahead_shipments,
            "decision": "APPROVAL_REQUIRED",
            "reason": (
                "CRITICAL shipment is requesting priority over earlier "
                "yard queue entries. Operations must review the impact."
            ),
            "approval_required": True,
            "execution_allowed": False,
            "alternative_allocation_only": True,
            "not_concurrent_with_baseline_yard_plan": True,
            "baseline_dock_conflict": baseline_item is not None,
            "would_displace_shipment_id": displaced_shipment_id,
            "warnings": warnings,
            "manual_capacity_review_required": manual_review,
            "audit_event_proposal": {
                "event_type": "CRITICAL_YARD_PRIORITY_OVERRIDE_PROPOSED",
                "performed_by": "FLEET_SCHEDULER",
                "event_details": {
                    "queue_position": position,
                    "would_precede_shipments": ahead_shipments,
                    "proposed_dock_id": proposed_dock_id,
                    "would_displace_shipment_id": displaced_shipment_id,
                },
            },
        }
        proposals.append(proposal)

        # Do not offer the same physical dock to a second CRITICAL proposal.
        del candidate_docks[proposed_dock_id]

    return proposals


def recommend_fleet_slots(

    facility_id: str,

    inbound_shipments: list[dict[str, Any]],

    slots: list[dict[str, Any]],

    facility: dict[str, Any],

    facility_rules: list[dict[str, Any]],

    dock_events: list[dict[str, Any]],

    limit_per_shipment: int = 1,

    planning_time: datetime | None = None,

) -> dict[str, Any]:

    """

    Produce fleet-wide appointment and yard-dock recommendations.

    This function is deliberately read-only: it does not create bookings,

    persist approvals, write audit records, or execute dock assignments.

    """

    if not facility_id or not facility_id.strip():

        raise ValueError("Facility ID cannot be empty.")

    if limit_per_shipment < 1:

        raise ValueError("Limit must be at least 1.")

    if facility.get("facility_id") != facility_id:

        raise ValueError("Facility ID does not match facility data.")

    planning_start = _parse_eta(

        planning_time or datetime.now().astimezone()

    )

     # Exclude historical and already-started slots from new recommendations.
     # Keep the original database records unchanged for historical reporting.
    working_slots = [
      dict(slot)
      for slot in slots
      if _parse_eta(slot["slot_start_ts"]) >= planning_start
]

    recommendations: list[dict[str, Any]] = []

    skipped_shipments: list[dict[str, Any]] = []

    unallocated_shipments: list[dict[str, Any]] = []

    for shipment in inbound_shipments:

        if shipment.get("destination_facility_id") != facility_id:

            raise ValueError(

                f"Shipment {shipment.get('shipment_id')} belongs to another facility."

            )

    occupied_dock_ids = _get_occupied_dock_ids(

        inbound_shipments,

        working_slots,

    )

    # Remove physical docks already reserved by called-to-dock/in-dock trucks.
    available_slots = [

        slot for slot in working_slots

        if slot.get("dock_id") not in occupied_dock_ids

    ]

    yard_recommendations, yard_unallocated = _recommend_yard_docks(

        inbound_shipments=inbound_shipments,

        slots=available_slots,

        facility_rules=facility_rules,

        occupied_dock_ids=occupied_dock_ids,

        dock_events=dock_events,

        planning_time=planning_start,

    )

    # Prevent transit appointments from overlapping the estimated yard
    # occupation window, while preserving later non-overlapping slots.
    for yard_item in yard_recommendations:

        dock_id = yard_item["dock_recommendation"]["dock_id"]

        yard_start = _parse_eta(yard_item["estimated_dock_start_ts"])

        yard_end = _parse_eta(yard_item["estimated_dock_release_ts"])

        for slot in available_slots:

            if slot.get("dock_id") != dock_id:

                continue

            slot_start = _parse_eta(slot["slot_start_ts"])

            slot_end = _parse_eta(slot["slot_end_ts"])

            if slot_start < yard_end and slot_end > yard_start:

                slot["availability_status"] = "PROVISIONALLY_ALLOCATED"

    # Transit scheduling remains priority then ETA ordered.
    ordered_shipments = sorted(

        inbound_shipments,

        key=lambda shipment: (

            PRIORITY_ORDER.get(shipment.get("priority_code") or "", 99),

            _parse_eta(shipment["effective_eta_ts"]),

        ),

    )

    for shipment in ordered_shipments:

        shipment_id = shipment["shipment_id"]

        status = shipment.get("current_status")

        if shipment.get("appointment_id"):

            skipped_shipments.append({

                "shipment_id": shipment_id,

                "reason": "Existing active appointment preserved.",

            })

            continue

        if status == "IN_DOCK":

            skipped_shipments.append({

                "shipment_id": shipment_id,

                "reason": "Truck is already unloading at a dock.",

            })

            continue

        if status in YARD_ALLOCATION_STATUSES:

            skipped_shipments.append({

                "shipment_id": shipment_id,

                "reason": "Handled by the yard allocation workflow.",

            })

            continue

        if status not in NEW_ALLOCATION_STATUSES:

            skipped_shipments.append({

                "shipment_id": shipment_id,

                "reason": "Shipment status is not eligible for allocation.",

            })

            continue

        vehicle = {

            "capacity_kg": shipment["capacity_kg"],

            "refrigeration_capable": shipment["refrigeration_capable"],

        }

        eta = {

            "effective_eta_ts": shipment["effective_eta_ts"],

            "eta_confidence": shipment.get("eta_confidence", "MEDIUM"),

        }

        scheduling_result = recommend_slots(

            shipment=shipment,

            eta=eta,

            slots=available_slots,

            vehicle=vehicle,

            earliest_start_ts=shipment["effective_eta_ts"],

            limit=limit_per_shipment,

            facility=facility,

            facility_rules=facility_rules,

            dock_events=dock_events,

        )

        if not scheduling_result["recommendations"]:

            unallocated_shipments.append({

                "shipment_id": shipment_id,

                "reason": scheduling_result["message"],

                "rejection_counts": scheduling_result.get("rejection_counts", {}),

            })

            continue

        selected_slot = scheduling_result["recommendations"][0]

        policy_context = ApprovalContext(

            shipment_id=shipment_id,

            requested_action="CREATE_APPOINTMENT",

            eta_confidence=shipment.get("eta_confidence", "MEDIUM"),

            operational_exception=False,

        )

        policy_decision = evaluate_decision(policy_context)

        selected_slot_data = next(

            (

                slot for slot in available_slots

                if slot["slot_id"] == selected_slot["slot_id"]

            ),

            None,

        )

        if selected_slot_data is None:

            raise ValueError(

                "Selected recommendation does not match an available slot."

            )

        selected_dock_id = selected_slot_data["dock_id"]

        selected_start = _parse_eta(selected_slot_data["slot_start_ts"])

        selected_end = _parse_eta(selected_slot_data["slot_end_ts"])

        # Block overlapping windows on the same physical dock.
        for slot in available_slots:

            if slot.get("dock_id") != selected_dock_id:

                continue

            slot_start = _parse_eta(slot["slot_start_ts"])

            slot_end = _parse_eta(slot["slot_end_ts"])

            if slot_start < selected_end and slot_end > selected_start:

                slot["availability_status"] = "PROVISIONALLY_ALLOCATED"

        recommendations.append({

            "shipment_id": shipment_id,

            "priority_code": shipment.get("priority_code"),

            "current_status": status,

            "slot_recommendation": selected_slot,

            "policy_decision": policy_decision.model_dump(),

            "provisional_allocation": True,

            "booking_created": False,

        })

    priority_override_proposals = _build_critical_override_proposals(

        inbound_shipments=inbound_shipments,

        slots=available_slots,

        facility_rules=facility_rules,

        occupied_dock_ids=occupied_dock_ids,

        dock_events=dock_events,

        yard_recommendations=yard_recommendations,

        planning_time=planning_start,

    )

    logger.info(

        "Fleet scheduling completed for facility %s: transit=%s, yard=%s, "

        "priority_override_proposals=%s, skipped=%s, unallocated=%s",

        facility_id,

        len(recommendations),

        len(yard_recommendations),

        len(priority_override_proposals),

        len(skipped_shipments),

        len(unallocated_shipments) + len(yard_unallocated),

    )

    return {

        "success": True,

        "facility_id": facility_id,

        "recommendations": recommendations,

        "yard_recommendations": yard_recommendations,

        "priority_override_proposals": priority_override_proposals,

        "skipped_shipments": skipped_shipments,

        "unallocated_shipments": unallocated_shipments,

        "yard_unallocated_shipments": yard_unallocated,

        "booking_created": False,

        "dock_assignment_executed": False,

    }

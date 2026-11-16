
import logging
from datetime import datetime
from typing import Any

from scheduling.scheduler import recommend_slots
from schemas.approval import ApprovalContext
from services.decision_policy import evaluate_decision

logger = logging.getLogger(__name__)


PRIORITY_ORDER = {
    "CRITICAL": 1,
    "HIGH": 2,
    "NORMAL": 3,
    "LOW": 4,
}

NEW_ALLOCATION_STATUSES = {
    "PLANNED",
    "ASSIGNED",
    "IN_TRANSIT",
    "AT_GATE",
    "WAITING",
}


def _parse_eta(value: str) -> datetime:
    eta = datetime.fromisoformat(value)

    if eta.tzinfo is None:
        raise ValueError("Shipment ETA must include a timezone.")

    return eta


def recommend_fleet_slots(
    facility_id: str,
    inbound_shipments: list[dict[str, Any]],
    slots: list[dict[str, Any]],
    facility: dict[str, Any],
    facility_rules: list[dict[str, Any]],
    dock_events: list[dict[str, Any]],
    limit_per_shipment: int = 1,
) -> dict[str, Any]:
    """
    Generate non-conflicting, provisional slot recommendations
    across all eligible inbound shipments at one facility.

    Does not create or modify database appointments.
    """

    if not facility_id or not facility_id.strip():
        raise ValueError("Facility ID cannot be empty.")

    if limit_per_shipment < 1:
        raise ValueError("Limit must be at least 1.")

    if facility["facility_id"] != facility_id:
        raise ValueError("Facility ID does not match facility data.")

    # Work on copies. Never mutate repository results.
    available_slots = [dict(slot) for slot in slots]

    recommendations = []
    skipped_shipments = []
    unallocated_shipments = []

    # Validate and order shipments by business priority,
    # followed by effective ETA.
    ordered_shipments = sorted(
        inbound_shipments,
        key=lambda shipment: (
            PRIORITY_ORDER.get(
                shipment["priority_code"],
                99
            ),
            _parse_eta(shipment["effective_eta_ts"])
        )
    )

    for shipment in ordered_shipments:

        shipment_id = shipment["shipment_id"]
        current_status = shipment["current_status"]

        # Do not schedule a shipment belonging to another facility.
        if shipment["destination_facility_id"] != facility_id:
            raise ValueError(
                f"Shipment {shipment_id} belongs to another facility."
            )

        # Preserve existing active appointments.
        if shipment.get("appointment_id"):
            skipped_shipments.append({
                "shipment_id": shipment_id,
                "reason": "Existing active appointment preserved."
            })
            continue

        # An in-dock truck already consumes dock capacity.
        if current_status == "IN_DOCK":
            skipped_shipments.append({
                "shipment_id": shipment_id,
                "reason": "Truck is already unloading at a dock."
            })
            continue

        # Only process known eligible shipment statuses.
        if current_status not in NEW_ALLOCATION_STATUSES:
            skipped_shipments.append({
                "shipment_id": shipment_id,
                "reason": "Shipment status is not eligible for allocation."
            })
            continue

        vehicle = {
            "capacity_kg": shipment["capacity_kg"],
            "refrigeration_capable": shipment[
                "refrigeration_capable"
            ],
        }

        eta = {
            "effective_eta_ts": shipment["effective_eta_ts"],
            "eta_confidence": shipment["eta_confidence"],
        }

        # Reuse the existing single-shipment scheduler.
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
                "rejection_counts": scheduling_result[
                    "rejection_counts"
                ],
            })
            continue

        selected_slot = scheduling_result["recommendations"][0]

        # Waiting and at-gate trucks need operations review.
        operational_exception = current_status in {
            "AT_GATE",
            "WAITING",
        }

        # Apply the human-in-the-loop decision policy.
        approval_context = ApprovalContext(
            shipment_id=shipment_id,
            requested_action="CREATE_APPOINTMENT",
            eta_confidence=shipment["eta_confidence"],
            operational_exception=operational_exception,
        )

        policy_decision = evaluate_decision(approval_context)

        # Mark this slot as provisionally allocated for this run.
        # This is an in-memory planning decision, NOT a booking.
        for slot in available_slots:
            if slot["slot_id"] == selected_slot["slot_id"]:
                slot["availability_status"] = (
                    "PROVISIONALLY_ALLOCATED"
                )
                break

        recommendations.append({
            "shipment_id": shipment_id,
            "priority_code": shipment["priority_code"],
            "current_status": current_status,
            "slot_recommendation": selected_slot,
            "policy_decision": policy_decision.model_dump(),
            "provisional_allocation": True,
            "booking_created": False,
        })

    logger.info(
        "Fleet scheduling completed for facility %s. "
        "Recommendations: %s, skipped: %s, unallocated: %s",
        facility_id,
        len(recommendations),
        len(skipped_shipments),
        len(unallocated_shipments),
    )

    return {
        "success": True,
        "facility_id": facility_id,
        "recommendations": recommendations,
        "skipped_shipments": skipped_shipments,
        "unallocated_shipments": unallocated_shipments,
        "booking_created": False,
    }


import logging
from datetime import datetime, time, timedelta, timezone
from typing import Any

logger = logging.getLogger(__name__)

BLOCKING_EVENT_TYPES = {
    "MAINTENANCE",
    "BREAKDOWN",
    "MANUAL_BLOCK",
}


def _parse_timestamp(value: str | datetime) -> datetime:
    """Convert an ISO timestamp to a timezone-aware datetime."""
    if isinstance(value, datetime):
        result = value
    else:
        result = datetime.fromisoformat(value)

    if result.tzinfo is None:
        raise ValueError("Timestamps must include a timezone.")

    return result


def _parse_rule_value(
    facility_rules: list[dict[str, Any]],
    rule_type: str,
    default: str | None = None,
) -> str | None:
    """Read an active facility rule as a string."""
    for rule in facility_rules:
        if (
            rule.get("rule_type") == rule_type
            and rule.get("active_flag", 1) == 1
        ):
            value = rule.get("rule_value")
            if value is not None:
                return str(value)

    return default


def _is_compatible(
    shipment: dict[str, Any],
    slot: dict[str, Any],
    vehicle: dict[str, Any],
    facility_rules: list[dict[str, Any]],
) -> bool:
    """Check shipment, vehicle and dock compatibility."""

    required_type = shipment["required_dock_type"]
    dock_type = slot["dock_type"]
    load_weight = shipment["load_weight_kg"]

    # Check required dock type.
    if required_type != "ANY" and dock_type != required_type:
        return False

    # Check facility heavy-load rule.
    heavy_limit_value = _parse_rule_value(
        facility_rules,
        "HEAVY_DOCK_REQUIRED_KG",
    )

    if heavy_limit_value is not None:
        heavy_limit = int(heavy_limit_value)

        if load_weight > heavy_limit and dock_type != "HEAVY":
            return False

    # Check refrigerated-load requirements.
    if shipment["temperature_control_required"]:
        if not slot["supports_refrigerated"]:
            return False

        if not vehicle["refrigeration_capable"]:
            return False

        reefer_rule_value = _parse_rule_value(
            facility_rules,
            "REEFER_DOCK_REQUIRED",
            "FALSE",
        )
        reefer_required = (
            (reefer_rule_value or "FALSE").upper() == "TRUE"
        )

        if reefer_required and dock_type != "REEFER":
            return False

    # Check vehicle and dock weight capacities.
    if vehicle["capacity_kg"] < load_weight:
        return False

    if slot["max_vehicle_weight_kg"] < load_weight:
        return False

    # Ignore docks that are not operational.
    if slot.get("dock_status") not in (None, "ACTIVE"):
        return False

    return True


def _get_effective_event_end(
    event: dict[str, Any],
    dock_events: list[dict[str, Any]],
) -> datetime:
    """
    Determine when a dock event ends.

    If the event has no end timestamp, look for a later REOPENED
    event for the same dock. If none exists, treat it as ongoing.
    """

    event_start = _parse_timestamp(event["event_start_ts"])

    if event.get("event_end_ts"):
        return _parse_timestamp(event["event_end_ts"])

    reopen_times = []

    for other_event in dock_events:
        if other_event.get("dock_id") != event.get("dock_id"):
            continue

        if other_event.get("event_type") != "REOPENED":
            continue

        reopen_time = _parse_timestamp(
            other_event["event_start_ts"]
        )

        if reopen_time > event_start:
            reopen_times.append(reopen_time)

    if reopen_times:
        return min(reopen_times)

    return datetime.max.replace(tzinfo=event_start.tzinfo)


def _get_dock_event_conflicts(
    slot: dict[str, Any],
    dock_events: list[dict[str, Any]],
) -> tuple[bool, list[str]]:
    """Check whether a dock event overlaps the proposed slot."""

    slot_start = _parse_timestamp(slot["slot_start_ts"])
    slot_end = _parse_timestamp(slot["slot_end_ts"])
    slot_dock_id = slot.get("dock_id")

    warnings = []

    for event in dock_events:
        if event.get("dock_id") != slot_dock_id:
            continue

        event_type = event.get("event_type")

        if event_type not in (
            BLOCKING_EVENT_TYPES | {"CAPACITY_REDUCTION"}
        ):
            continue

        event_start = _parse_timestamp(event["event_start_ts"])
        event_end = _get_effective_event_end(event, dock_events)

        # No overlap if the event ends at the slot start,
        # or begins at the slot end.
        overlaps = (
            event_start < slot_end
            and event_end > slot_start
        )

        if not overlaps:
            continue

        reason = event.get("reason", "Dock event")

        if event_type in BLOCKING_EVENT_TYPES:
            return True, [f"{event_type}: {reason}"]

        if event_type == "CAPACITY_REDUCTION":
            warnings.append(
                "Capacity reduction reported for this dock: "
                f"{reason}. Manual capacity validation is required."
            )

    return False, warnings


def recommend_slots(
    shipment: dict[str, Any],
    eta: dict[str, Any],
    slots: list[dict[str, Any]],
    vehicle: dict[str, Any],
    earliest_start_ts: str | datetime,
    limit: int = 5,
    facility: dict[str, Any] | None = None,
    facility_rules: list[dict[str, Any]] | None = None,
    dock_events: list[dict[str, Any]] | None = None,
) -> dict[str, Any]:
    """
    Return feasible dock-slot recommendations.

    This function only recommends slots.
    It does not create, update or cancel appointments.
    """

    if limit < 1:
        raise ValueError("Limit must be at least 1.")

    facility_rules = facility_rules or []
    dock_events = dock_events or []

    try:
        earliest_start = _parse_timestamp(earliest_start_ts)
        effective_eta = _parse_timestamp(
            eta["effective_eta_ts"]
        )

        earliest_feasible = max(
            earliest_start,
            effective_eta,
        )

        unload_minutes = int(
            shipment["expected_unload_min"]
        )

        if unload_minutes <= 0:
            raise ValueError(
                "Expected unload duration must be positive."
            )

        # Facility operating hours.
        open_time = None
        close_time = None

        if facility:
            open_time = time.fromisoformat(
                facility["open_time"]
            )
            close_time = time.fromisoformat(
                facility["close_time"]
            )

        # Last permitted new unloading start time.
        last_start_value = _parse_rule_value(
            facility_rules,
            "LAST_NEW_START_TIME",
        )

        last_start_time = (
            time.fromisoformat(last_start_value)
            if last_start_value
            else None
        )

        # Early check-in rule.
        early_limit_value = _parse_rule_value(
            facility_rules,
            "CHECKIN_EARLY_LIMIT_MIN",
            "0",
        )
        early_limit = int(early_limit_value or "0")

        candidates = []

        rejection_counts = {
            "unavailable": 0,
            "too_early": 0,
            "insufficient_duration": 0,
            "outside_facility_hours": 0,
            "after_last_start_time": 0,
            "incompatible": 0,
            "dock_event": 0,
        }

        for slot in slots:

            # Only consider available slots.
            if slot["availability_status"] != "AVAILABLE":
                rejection_counts["unavailable"] += 1
                continue

            slot_start = _parse_timestamp(
                slot["slot_start_ts"]
            )
            slot_end = _parse_timestamp(
                slot["slot_end_ts"]
            )

            if slot_end <= slot_start:
                continue

            # Slot must start at or after the feasible ETA.
            if slot_start < earliest_feasible:
                rejection_counts["too_early"] += 1
                continue

            available_minutes = int(
                (slot_end - slot_start).total_seconds() / 60
            )

            if available_minutes < unload_minutes:
                rejection_counts["insufficient_duration"] += 1
                continue

            # Check facility operating hours.
            if open_time and close_time:
                if (
                    slot_start.time() < open_time
                    or slot_end.time() > close_time
                ):
                    rejection_counts[
                        "outside_facility_hours"
                    ] += 1
                    continue

            # No new unloading operation after the configured time.
            if (
                last_start_time
                and slot_start.time() > last_start_time
            ):
                rejection_counts[
                    "after_last_start_time"
                ] += 1
                continue

            # Check dock, vehicle and shipment compatibility.
            if not _is_compatible(
                shipment,
                slot,
                vehicle,
                facility_rules,
            ):
                rejection_counts["incompatible"] += 1
                continue

            # Check maintenance, breakdown and other dock events.
            has_conflict, event_warnings = (
                _get_dock_event_conflicts(
                    slot,
                    dock_events,
                )
            )

            if has_conflict:
                rejection_counts["dock_event"] += 1
                continue

            slot_warnings = list(event_warnings)

            # Warn if arrival is earlier than the allowed
            # check-in window for this appointment.
            earliest_checkin = (
                slot_start
                - timedelta(minutes=early_limit)
            )

            if effective_eta < earliest_checkin:
                slot_warnings.append(
                    "The ETA is earlier than the permitted "
                    "check-in window. The driver may need to wait."
                )

            candidates.append(
                {
                    "slot_id": slot["slot_id"],
                    "dock_id": slot["dock_id"],
                    "dock_code": slot["dock_code"],
                    "dock_type": slot["dock_type"],
                    "start_time": slot_start.isoformat(),
                    "end_time": slot_end.isoformat(),
                    "unload_duration_min": unload_minutes,
                    "warnings": slot_warnings,
                }
            )

        # Earlier feasible slots are ranked first.
        candidates.sort(
            key=lambda item: (
                item["start_time"],
                item["dock_code"],
            )
        )

        confidence = eta.get(
            "eta_confidence",
            "MEDIUM",
        )

        general_warnings = []

        if confidence == "LOW":
            general_warnings.append(
                "ETA confidence is LOW. Recommendations are "
                "conditional on the driver arriving as declared."
            )

        recommendations = candidates[:limit]

        if recommendations:
            message = (
                f"Found {len(recommendations)} feasible "
                "slot recommendation(s)."
            )
        else:
            message = (
                "No feasible slots were found for the supplied "
                "ETA, vehicle, dock and facility constraints."
            )

        logger.info(
            "Scheduling completed for shipment %s. "
            "Recommendations: %s",
            shipment["shipment_id"],
            len(recommendations),
        )

        return {
            "success": True,
            "message": message,
            "shipment_id": shipment["shipment_id"],
            "effective_eta": effective_eta.isoformat(),
            "eta_confidence": confidence,
            "earliest_feasible_start": (
                earliest_feasible.isoformat()
            ),
            "recommendations": recommendations,
            "rejection_counts": rejection_counts,
            "warnings": general_warnings,
            "booking_created": False,
        }

    except (KeyError, TypeError, ValueError):
        logger.exception(
            "Invalid input to scheduling engine."
        )
        raise

    except Exception:
        logger.exception(
            "Unexpected scheduling engine failure."
        )
        raise

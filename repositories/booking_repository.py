
import json
import logging
import uuid
from datetime import datetime, time

from database.connection import get_connection

logger = logging.getLogger(__name__)


ACTIVE_APPOINTMENT_STATUSES = (
    "PENDING_CONFIRMATION",
    "CONFIRMED",
    "IN_PROGRESS",
)

BLOCKING_EVENT_TYPES = {
    "MAINTENANCE",
    "BREAKDOWN",
    "MANUAL_BLOCK",
}


def _parse_timestamp(value: str) -> datetime:
    parsed = datetime.fromisoformat(value)

    if parsed.tzinfo is None:
        raise ValueError(
            "Timestamp must include a timezone."
        )

    return parsed


def _get_facility_rules(
    connection,
    facility_id: str,
) -> dict:

    rows = connection.execute(
        """
        SELECT
            rule_type,
            rule_value
        FROM facility_rules
        WHERE facility_id = ?
          AND active_flag = 1
        """,
        (facility_id,),
    ).fetchall()

    return {
        row["rule_type"]: row["rule_value"]
        for row in rows
    }


def _validate_booking_eligibility(
    connection,
    approval: dict,
) -> dict:

    shipment_id = approval["shipment_id"]
    slot_id = approval["proposed_slot_id"]

    result = connection.execute(
        """
        SELECT
            s.shipment_id,
            s.destination_facility_id,
            s.load_weight_kg,
            s.required_dock_type,
            s.temperature_control_required,
            s.expected_unload_min,

            v.capacity_kg,
            v.refrigeration_capable,
            v.active_flag AS vehicle_active,

            sl.slot_id,
            sl.facility_id,
            sl.slot_status,
            sl.slot_start_ts,
            sl.slot_end_ts,

            d.dock_id,
            d.dock_type,
            d.supports_refrigerated,
            d.max_vehicle_weight_kg,
            d.dock_status,

            f.open_time,
            f.close_time,
            f.active_flag AS facility_active

        FROM shipments s

        JOIN vehicles v
            ON v.vehicle_id = s.vehicle_id

        JOIN appointment_slots sl
            ON sl.slot_id = ?

        JOIN docks d
            ON d.dock_id = sl.dock_id

        JOIN facilities f
            ON f.facility_id = sl.facility_id

        WHERE s.shipment_id = ?
        """,
        (slot_id, shipment_id),
    ).fetchone()

    if result is None:
        raise ValueError(
            "Shipment or proposed slot not found."
        )

    data = dict(result)

    # 1. Facility and slot validation.
    if data["facility_active"] != 1:
        raise ValueError(
            "Destination facility is inactive."
        )

    if (
        data["destination_facility_id"]
        != data["facility_id"]
    ):
        raise ValueError(
            "Proposed slot belongs to another facility."
        )

    if data["slot_status"] != "OPEN":
        raise ValueError(
            "Proposed slot is not open."
        )

    # 2. Vehicle validation.
    if data["vehicle_active"] != 1:
        raise ValueError(
            "Assigned vehicle is inactive."
        )

    if data["load_weight_kg"] > data["capacity_kg"]:
        raise ValueError(
            "Shipment weight exceeds vehicle capacity."
        )

    # 3. Dock validation.
    if data["dock_status"] != "ACTIVE":
        raise ValueError(
            "Proposed dock is not active."
        )

    if (
        data["load_weight_kg"]
        > data["max_vehicle_weight_kg"]
    ):
        raise ValueError(
            "Shipment weight exceeds dock capacity."
        )

    required_dock = data["required_dock_type"]

    if (
        required_dock != "ANY"
        and required_dock != data["dock_type"]
    ):
        raise ValueError(
            "Proposed dock type is incompatible."
        )

    # 4. Refrigeration validation.
    rules = _get_facility_rules(
        connection,
        data["facility_id"],
    )

    if data["temperature_control_required"]:

        if data["supports_refrigerated"] != 1:
            raise ValueError(
                "Proposed dock does not support refrigeration."
            )

        if data["refrigeration_capable"] != 1:
            raise ValueError(
                "Assigned vehicle is not refrigeration capable."
            )

        reefer_required = (
            rules.get(
                "REEFER_DOCK_REQUIRED",
                "FALSE",
            ).upper() == "TRUE"
        )

        if (
            reefer_required
            and data["dock_type"] != "REEFER"
        ):
            raise ValueError(
                "Facility rules require a REEFER dock."
            )

    # 5. Heavy shipment facility rule.
    heavy_limit = rules.get(
        "HEAVY_DOCK_REQUIRED_KG"
    )

    if heavy_limit is not None:
        if (
            data["load_weight_kg"] > int(heavy_limit)
            and data["dock_type"] != "HEAVY"
        ):
            raise ValueError(
                "Facility rules require a HEAVY dock for this load."
            )

    # 6. Slot duration and facility operating hours.
    slot_start = _parse_timestamp(
        data["slot_start_ts"]
    )

    slot_end = _parse_timestamp(
        data["slot_end_ts"]
    )

    if slot_end <= slot_start:
        raise ValueError(
            "Invalid appointment slot duration."
        )

    required_duration = (
        data["expected_unload_min"] * 60
    )

    actual_duration = (
        slot_end - slot_start
    ).total_seconds()

    if actual_duration < required_duration:
        raise ValueError(
            "Appointment slot is shorter than expected unload duration."
        )

    open_time = time.fromisoformat(
        data["open_time"]
    )

    close_time = time.fromisoformat(
        data["close_time"]
    )

    if (
        slot_start.date() != slot_end.date()
        or slot_start.time() < open_time
        or slot_end.time() > close_time
    ):
        raise ValueError(
            "Appointment slot is outside facility operating hours."
        )

    # 7. Last permitted start time.
    last_start = rules.get(
        "LAST_NEW_START_TIME"
    )

    if last_start is not None:
        if (
            slot_start.time()
            > time.fromisoformat(last_start)
        ):
            raise ValueError(
                "Appointment starts after the facility's "
                "last permitted start time."
            )

    # 8. Dock event validation.
    events = connection.execute(
        """
        SELECT
            dock_event_id,
            event_type,
            event_start_ts,
            event_end_ts
        FROM dock_status_events
        WHERE dock_id = ?
          AND event_type IN (
              'MAINTENANCE',
              'BREAKDOWN',
              'CAPACITY_REDUCTION',
              'REOPENED',
              'MANUAL_BLOCK'
          )
        """,
        (data["dock_id"],),
    ).fetchall()

    for event in events:

        event_start = _parse_timestamp(
            event["event_start_ts"]
        )

        event_end_value = event["event_end_ts"]

        if event_end_value is None:

            reopened = connection.execute(
                """
                SELECT event_start_ts
                FROM dock_status_events
                WHERE dock_id = ?
                  AND event_type = 'REOPENED'
                  AND event_start_ts > ?
                ORDER BY event_start_ts
                LIMIT 1
                """,
                (
                    data["dock_id"],
                    event["event_start_ts"],
                ),
            ).fetchone()

            if reopened is None:
                event_end = datetime.max.replace(
                    tzinfo=event_start.tzinfo
                )
            else:
                event_end = _parse_timestamp(
                    reopened["event_start_ts"]
                )

        else:
            event_end = _parse_timestamp(
                event_end_value
            )

        overlaps = (
            event_start < slot_end
            and event_end > slot_start
        )

        if (
            overlaps
            and event["event_type"] in BLOCKING_EVENT_TYPES
        ):
            raise ValueError(
                f"Dock is unavailable due to "
                f"{event['event_type']}."
            )

        if (
            overlaps
            and event["event_type"] == "CAPACITY_REDUCTION"
        ):
            raise ValueError(
                "Dock has a capacity reduction during this slot. "
                "Manual operational review is required."
            )

    return data


def create_appointment_from_approval(
    approval_request_id: str,
    performed_by: str,
) -> dict:

    if (
        not approval_request_id
        or not approval_request_id.strip()
    ):
        raise ValueError(
            "Approval request ID is required."
        )

    if not performed_by or not performed_by.strip():
        raise ValueError(
            "Performed by is required."
        )

    connection = None

    try:
        connection = get_connection()

        # Reserve the SQLite write transaction.
        connection.execute(
            "BEGIN IMMEDIATE"
        )

        # 1. Retrieve and validate approval.
        approval = connection.execute(
            """
            SELECT *
            FROM approval_requests
            WHERE approval_request_id = ?
            """,
            (approval_request_id.strip(),),
        ).fetchone()

        if approval is None:
            raise ValueError(
                "Approval request not found."
            )

        approval = dict(approval)

        if approval["approval_status"] != "APPROVED":
            raise ValueError(
                "Approval request is not approved."
            )

        if (
            approval["requested_action"]
            != "CREATE_APPOINTMENT"
        ):
            raise ValueError(
                "Only approved appointment creation is supported."
            )

        if not approval["proposed_slot_id"]:
            raise ValueError(
                "Approval request has no proposed slot."
            )

        # 2. Revalidate operational eligibility.
        booking_data = _validate_booking_eligibility(
            connection,
            approval,
        )

        slot_id = approval["proposed_slot_id"]
        shipment_id = approval["shipment_id"]

        # 3. Check slot occupancy.
        slot_occupancy = connection.execute(
            """
            SELECT appointment_id
            FROM appointments
            WHERE slot_id = ?
              AND appointment_status IN (?, ?, ?)
            LIMIT 1
            """,
            (
                slot_id,
                *ACTIVE_APPOINTMENT_STATUSES,
            ),
        ).fetchone()

        if slot_occupancy is not None:
            raise ValueError(
                "Proposed slot is already occupied."
            )

        # 4. Check shipment occupancy.
        shipment_occupancy = connection.execute(
            """
            SELECT appointment_id
            FROM appointments
            WHERE shipment_id = ?
              AND is_current = 1
              AND appointment_status IN (?, ?, ?)
            LIMIT 1
            """,
            (
                shipment_id,
                *ACTIVE_APPOINTMENT_STATUSES,
            ),
        ).fetchone()

        if shipment_occupancy is not None:
            raise ValueError(
                "Shipment already has an active appointment."
            )

        # 5. Create appointment.
        appointment_id = (
            f"APT-{uuid.uuid4().hex[:12].upper()}"
        )

        timestamp = datetime.now().astimezone().isoformat()

        connection.execute(
            """
            INSERT INTO appointments (
                appointment_id,
                shipment_id,
                slot_id,
                appointment_status,
                booking_source,
                is_current,
                booked_at,
                confirmed_at,
                cancelled_at,
                cancellation_reason,
                replaced_appointment_id,
                warehouse_confirmation_ref,
                updated_at
            )
            VALUES (
                ?, ?, ?, 'PENDING_CONFIRMATION',
                'SCHEDULING_TOOL', 1, ?,
                NULL, NULL, NULL, NULL, NULL, ?
            )
            """,
            (
                appointment_id,
                shipment_id,
                slot_id,
                timestamp,
                timestamp,
            ),
        )

        # 6. Write audit event in the same transaction.
        audit_event_id = str(uuid.uuid4())

        connection.execute(
            """
            INSERT INTO audit_events (
                audit_event_id,
                shipment_id,
                approval_request_id,
                event_type,
                performed_by,
                actor_role,
                previous_value_json,
                new_value_json,
                event_details_json,
                correlation_id,
                event_timestamp
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                audit_event_id,
                shipment_id,
                approval_request_id.strip(),
                "APPOINTMENT_CREATED",
                performed_by.strip(),
                "OPERATIONS",
                None,
                json.dumps({
                    "appointment_id": appointment_id,
                    "slot_id": slot_id,
                    "appointment_status": "PENDING_CONFIRMATION",
                }),
                json.dumps({
                    "booking_source": "SCHEDULING_TOOL",
                    "dock_id": booking_data["dock_id"],
                }),
                approval_request_id.strip(),
                timestamp,
            ),
        )

        # 7. Commit appointment and audit together.
        connection.commit()

        logger.info(
            "Appointment %s created for shipment %s.",
            appointment_id,
            shipment_id,
        )

        return {
            "appointment_id": appointment_id,
            "shipment_id": shipment_id,
            "slot_id": slot_id,
            "appointment_status": "PENDING_CONFIRMATION",
            "booking_created": True,
            "audit_event_id": audit_event_id,
        }

    except Exception:
        if connection is not None:
            connection.rollback()

        logger.exception(
            "Appointment creation failed for approval %s.",
            approval_request_id,
        )

        raise

    finally:
        if connection is not None:
            connection.close()

def _get_approved_workflow_request(
    connection,
    approval_request_id: str,
    expected_action: str,
) -> dict:
    row = connection.execute(
        """
        SELECT *
        FROM approval_requests
        WHERE approval_request_id = ?
        """,
        (approval_request_id,),
    ).fetchone()

    if row is None:
        raise ValueError("Approval request not found.")

    approval = dict(row)

    if approval["approval_status"] != "APPROVED":
        raise ValueError("Approval request is not approved.")

    if approval["requested_action"] != expected_action:
        raise ValueError(
            f"Expected an approved {expected_action} request."
        )

    # Prevent the same approved request from executing twice.
    existing_execution = connection.execute(
        """
        SELECT audit_event_id
        FROM audit_events
        WHERE approval_request_id = ?
          AND event_type IN (
              'APPOINTMENT_RESCHEDULED',
              'APPOINTMENT_CANCELLED'
          )
        LIMIT 1
        """,
        (approval_request_id,),
    ).fetchone()

    if existing_execution is not None:
        raise ValueError(
            "This approval request has already been executed."
        )

    try:
        context = json.loads(approval["request_context_json"])
    except (TypeError, json.JSONDecodeError) as error:
        raise ValueError(
            "Approval request context is invalid."
        ) from error

    if not isinstance(context, dict):
        raise ValueError("Approval request context must be an object.")

    approval["context"] = context
    return approval


def _get_current_appointment(
    connection,
    shipment_id: str,
    appointment_id: str,
) -> dict:
    row = connection.execute(
        """
        SELECT
            appointment_id,
            shipment_id,
            slot_id,
            appointment_status,
            booking_source,
            is_current,
            booked_at,
            confirmed_at,
            replaced_appointment_id
        FROM appointments
        WHERE appointment_id = ?
          AND shipment_id = ?
        """,
        (appointment_id, shipment_id),
    ).fetchone()

    if row is None:
        raise ValueError("Appointment not found for this shipment.")

    appointment = dict(row)

    if (
        appointment["is_current"] != 1
        or appointment["appointment_status"]
        not in ACTIVE_APPOINTMENT_STATUSES
    ):
        raise ValueError("Appointment is not currently active.")

    if appointment["appointment_status"] == "IN_PROGRESS":
        raise ValueError(
            "An appointment already in progress cannot be changed."
        )

    return appointment


def _insert_workflow_audit(
    connection,
    shipment_id: str,
    approval_request_id: str,
    event_type: str,
    performed_by: str,
    previous_value: dict,
    new_value: dict,
    details: dict,
    timestamp: str,
) -> str:
    audit_event_id = str(uuid.uuid4())

    connection.execute(
        """
        INSERT INTO audit_events (
            audit_event_id,
            shipment_id,
            approval_request_id,
            event_type,
            performed_by,
            actor_role,
            previous_value_json,
            new_value_json,
            event_details_json,
            correlation_id,
            event_timestamp
        )
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        """,
        (
            audit_event_id,
            shipment_id,
            approval_request_id,
            event_type,
            performed_by,
            "OPERATIONS",
            json.dumps(previous_value),
            json.dumps(new_value),
            json.dumps(details),
            approval_request_id,
            timestamp,
        ),
    )

    return audit_event_id


def reschedule_appointment_from_approval(
    approval_request_id: str,
    performed_by: str,
) -> dict:
    if not approval_request_id or not approval_request_id.strip():
        raise ValueError("Approval request ID is required.")

    if not performed_by or not performed_by.strip():
        raise ValueError("Performed by is required.")

    connection = None

    try:
        connection = get_connection()
        connection.execute("BEGIN IMMEDIATE")

        approval = _get_approved_workflow_request(
            connection,
            approval_request_id.strip(),
            "RESCHEDULE_APPOINTMENT",
        )

        shipment_id = approval["shipment_id"]
        context = approval["context"]

        old_appointment_id = context.get("appointment_id")
        reason = context.get("reason")

        if not old_appointment_id:
            raise ValueError(
                "Original appointment ID is missing from approval context."
            )

        if not reason or not str(reason).strip():
            raise ValueError("Rescheduling reason is required.")

        new_slot_id = approval["proposed_slot_id"]

        if not new_slot_id:
            raise ValueError("Proposed replacement slot is required.")

        old_appointment = _get_current_appointment(
            connection,
            shipment_id,
            old_appointment_id,
        )

        # Revalidate the replacement slot inside the transaction.
        booking_data = _validate_booking_eligibility(
            connection,
            approval,
        )

        # Do not allow the replacement to be the original slot.
        if new_slot_id == old_appointment["slot_id"]:
            raise ValueError(
                "Replacement slot must differ from the current slot."
            )

        # Check whether another active booking occupies the new slot.
        occupied = connection.execute(
            """
            SELECT appointment_id
            FROM appointments
            WHERE slot_id = ?
              AND appointment_status IN (?, ?, ?)
            LIMIT 1
            """,
            (
                new_slot_id,
                *ACTIVE_APPOINTMENT_STATUSES,
            ),
        ).fetchone()

        if occupied is not None:
            raise ValueError("Replacement slot is already occupied.")

        timestamp = datetime.now().astimezone().isoformat()

        new_appointment_id = (
            f"APT-{uuid.uuid4().hex[:12].upper()}"
        )

        # Release the old active appointment within this transaction.
        connection.execute(
            """
            UPDATE appointments
            SET
                appointment_status = 'CANCELLED',
                is_current = 0,
                cancelled_at = ?,
                cancellation_reason = ?,
                updated_at = ?
            WHERE appointment_id = ?
              AND shipment_id = ?
              AND is_current = 1
              AND appointment_status IN (?, ?)
            """,
            (
                timestamp,
                f"Rescheduled: {reason.strip()}",
                timestamp,
                old_appointment_id,
                shipment_id,
                "PENDING_CONFIRMATION",
                "CONFIRMED",
            ),
        )

        if connection.execute(
            "SELECT changes()"
        ).fetchone()[0] != 1:
            raise ValueError(
                "Original appointment changed before rescheduling."
            )

        # Create replacement and retain the old appointment reference.
        connection.execute(
            """
            INSERT INTO appointments (
                appointment_id,
                shipment_id,
                slot_id,
                appointment_status,
                booking_source,
                is_current,
                booked_at,
                confirmed_at,
                cancelled_at,
                cancellation_reason,
                replaced_appointment_id,
                warehouse_confirmation_ref,
                updated_at
            )
            VALUES (
                ?, ?, ?, 'PENDING_CONFIRMATION',
                'SCHEDULING_TOOL', 1, ?,
                NULL, NULL, NULL, ?, NULL, ?
            )
            """,
            (
                new_appointment_id,
                shipment_id,
                new_slot_id,
                timestamp,
                old_appointment_id,
                timestamp,
            ),
        )

        previous_value = {
            "appointment_id": old_appointment_id,
            "slot_id": old_appointment["slot_id"],
            "appointment_status": old_appointment["appointment_status"],
        }

        new_value = {
            "appointment_id": new_appointment_id,
            "slot_id": new_slot_id,
            "appointment_status": "PENDING_CONFIRMATION",
            "replaced_appointment_id": old_appointment_id,
        }

        audit_event_id = _insert_workflow_audit(
            connection=connection,
            shipment_id=shipment_id,
            approval_request_id=approval_request_id.strip(),
            event_type="APPOINTMENT_RESCHEDULED",
            performed_by=performed_by.strip(),
            previous_value=previous_value,
            new_value=new_value,
            details={
                "reason": reason.strip(),
                "dock_id": booking_data["dock_id"],
            },
            timestamp=timestamp,
        )

        connection.commit()

        return {
            "appointment_id": new_appointment_id,
            "previous_appointment_id": old_appointment_id,
            "shipment_id": shipment_id,
            "slot_id": new_slot_id,
            "appointment_status": "PENDING_CONFIRMATION",
            "booking_created": True,
            "audit_event_id": audit_event_id,
        }

    except Exception:
        if connection is not None:
            connection.rollback()

        logger.exception(
            "Appointment rescheduling failed for approval %s.",
            approval_request_id,
        )
        raise

    finally:
        if connection is not None:
            connection.close()


def cancel_appointment_from_approval(
    approval_request_id: str,
    performed_by: str,
) -> dict:
    if not approval_request_id or not approval_request_id.strip():
        raise ValueError("Approval request ID is required.")

    if not performed_by or not performed_by.strip():
        raise ValueError("Performed by is required.")

    connection = None

    try:
        connection = get_connection()
        connection.execute("BEGIN IMMEDIATE")

        approval = _get_approved_workflow_request(
            connection,
            approval_request_id.strip(),
            "CANCEL_APPOINTMENT",
        )

        shipment_id = approval["shipment_id"]
        context = approval["context"]

        appointment_id = context.get("appointment_id")
        reason = context.get("reason")

        if not appointment_id:
            raise ValueError(
                "Appointment ID is missing from approval context."
            )

        if not reason or not str(reason).strip():
            raise ValueError("Cancellation reason is required.")

        appointment = _get_current_appointment(
            connection,
            shipment_id,
            appointment_id,
        )

        timestamp = datetime.now().astimezone().isoformat()

        connection.execute(
            """
            UPDATE appointments
            SET
                appointment_status = 'CANCELLED',
                is_current = 0,
                cancelled_at = ?,
                cancellation_reason = ?,
                updated_at = ?
            WHERE appointment_id = ?
              AND shipment_id = ?
              AND is_current = 1
              AND appointment_status IN (?, ?)
            """,
            (
                timestamp,
                reason.strip(),
                timestamp,
                appointment_id,
                shipment_id,
                "PENDING_CONFIRMATION",
                "CONFIRMED",
            ),
        )

        if connection.execute(
            "SELECT changes()"
        ).fetchone()[0] != 1:
            raise ValueError(
                "Appointment changed before cancellation."
            )

        audit_event_id = _insert_workflow_audit(
            connection=connection,
            shipment_id=shipment_id,
            approval_request_id=approval_request_id.strip(),
            event_type="APPOINTMENT_CANCELLED",
            performed_by=performed_by.strip(),
            previous_value={
                "appointment_id": appointment_id,
                "slot_id": appointment["slot_id"],
                "appointment_status": appointment["appointment_status"],
            },
            new_value={
                "appointment_id": appointment_id,
                "appointment_status": "CANCELLED",
                "is_current": 0,
            },
            details={
                "reason": reason.strip(),
            },
            timestamp=timestamp,
        )

        connection.commit()

        return {
            "appointment_id": appointment_id,
            "shipment_id": shipment_id,
            "appointment_status": "CANCELLED",
            "booking_cancelled": True,
            "audit_event_id": audit_event_id,
        }

    except Exception:
        if connection is not None:
            connection.rollback()

        logger.exception(
            "Appointment cancellation failed for approval %s.",
            approval_request_id,
        )
        raise

    finally:
        if connection is not None:
            connection.close()

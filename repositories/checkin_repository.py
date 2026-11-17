
import logging
import sqlite3
import uuid

from datetime import datetime

from database.connection import get_connection


logger = logging.getLogger(__name__)


def _parse_timestamp(value: str) -> datetime:

    try:
        timestamp = datetime.fromisoformat(value)

    except (ValueError, TypeError):
        raise ValueError(
            "Gate-in timestamp must be valid ISO-8601."
        )

    if timestamp.tzinfo is None or timestamp.utcoffset() is None:
        raise ValueError(
            "Gate-in timestamp must include timezone information."
        )

    return timestamp


def record_gate_checkin(
    shipment_id: str,
    facility_id: str,
    gate_in_ts: str,
    notes: str | None = None,
) -> dict:

    # Step 1: Validate input.
    if not shipment_id or not shipment_id.strip():
        raise ValueError("Shipment ID cannot be empty.")

    if not facility_id or not facility_id.strip():
        raise ValueError("Facility ID cannot be empty.")

    shipment_id = shipment_id.strip()
    facility_id = facility_id.strip()

    gate_timestamp = _parse_timestamp(gate_in_ts)

    if notes is not None:
        notes = notes.strip() or None

    connection = None

    try:
        connection = get_connection()
        connection.execute("BEGIN IMMEDIATE")

        # Step 2: Retrieve shipment and destination facility.
        shipment = connection.execute(
            """
            SELECT
                shipment_id,
                destination_facility_id,
                current_status
            FROM shipments
            WHERE shipment_id = ?
            """,
            (shipment_id,),
        ).fetchone()

        if shipment is None:
            raise ValueError("Shipment does not exist.")

        # Step 3: Validate destination facility.
        if shipment["destination_facility_id"] != facility_id:
            raise ValueError(
                "Facility does not match shipment destination."
            )

        # Step 4: Check for an existing check-in BEFORE
        # validating shipment status.
        existing = connection.execute(
            """
            SELECT checkin_id
            FROM facility_checkins
            WHERE shipment_id = ?
            """,
            (shipment_id,),
        ).fetchone()

        if existing is not None:
            raise ValueError(
                "A check-in record already exists for this shipment."
            )

        # Step 5: Validate shipment status.
        if shipment["current_status"] not in (
            "PLANNED",
            "ASSIGNED",
            "IN_TRANSIT",
        ):
            raise ValueError(
                "Shipment is not eligible for gate check-in."
            )

        # Step 6: Verify facility is active.
        facility = connection.execute(
            """
            SELECT
                facility_id,
                active_flag
            FROM facilities
            WHERE facility_id = ?
            """,
            (facility_id,),
        ).fetchone()

        if facility is None or facility["active_flag"] != 1:
            raise ValueError("Facility is unavailable.")

        # Step 7: Retrieve the current appointment window.
        appointment = connection.execute(
            """
            SELECT
                sl.slot_start_ts,
                sl.slot_end_ts
            FROM appointments ap
            JOIN appointment_slots sl
                ON sl.slot_id = ap.slot_id
            WHERE ap.shipment_id = ?
              AND ap.is_current = 1
              AND ap.appointment_status IN (
                  'PENDING_CONFIRMATION',
                  'CONFIRMED'
              )
            ORDER BY ap.booked_at DESC
            LIMIT 1
            """,
            (shipment_id,),
        ).fetchone()

        arrival_state = None

        if appointment is not None:

            slot_start = _parse_timestamp(
                appointment["slot_start_ts"]
            )

            slot_end = _parse_timestamp(
                appointment["slot_end_ts"]
            )

            if gate_timestamp < slot_start:
                arrival_state = "EARLY"

            elif gate_timestamp <= slot_end:
                arrival_state = "ON_TIME"

            else:
                arrival_state = "LATE"

        # Step 8: Generate check-in metadata.
        checkin_id = (
            f"CHK-{uuid.uuid4().hex[:12].upper()}"
        )

        updated_at = datetime.now().astimezone().isoformat()

        # Step 9: Insert gate check-in record.
        connection.execute(
            """
            INSERT INTO facility_checkins (
                checkin_id,
                shipment_id,
                facility_id,
                gate_in_ts,
                arrival_state,
                queue_state,
                notes,
                updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                checkin_id,
                shipment_id,
                facility_id,
                gate_timestamp.isoformat(),
                arrival_state,
                "NOT_QUEUED",
                notes,
                updated_at,
            ),
        )

        # Step 10: Update shipment operational status.
        connection.execute(
            """
            UPDATE shipments
            SET
                current_status = 'AT_GATE',
                updated_at = ?
            WHERE shipment_id = ?
            """,
            (updated_at, shipment_id),
        )

        # Step 11: Commit both changes together.
        connection.commit()

        logger.info(
            "Gate check-in recorded for shipment %s.",
            shipment_id,
        )

        return {
            "checkin_id": checkin_id,
            "shipment_id": shipment_id,
            "facility_id": facility_id,
            "gate_in_ts": gate_timestamp.isoformat(),
            "arrival_state": arrival_state,
            "queue_state": "NOT_QUEUED",
            "shipment_status": "AT_GATE",
        }

    except ValueError:
        if connection is not None:
            connection.rollback()
        raise

    except sqlite3.Error:
        if connection is not None:
            connection.rollback()

        logger.exception(
            "Database error during gate check-in for %s.",
            shipment_id,
        )
        raise

    except Exception:
        if connection is not None:
            connection.rollback()

        logger.exception(
            "Unexpected gate check-in error for %s.",
            shipment_id,
        )
        raise

    finally:
        if connection is not None:
            connection.close()

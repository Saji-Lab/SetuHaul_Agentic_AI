
import logging
import sqlite3
from datetime import datetime

from database.connection import get_connection


logger = logging.getLogger(__name__)


VALID_WAITING_STATES = {
    "WAITING_EARLY",
    "WAITING_LATE",
    "WAITING_DOCK_UNAVAILABLE",
}

ACTIVE_QUEUE_STATES = (
    "WAITING_EARLY",
    "WAITING_LATE",
    "WAITING_DOCK_UNAVAILABLE",
    "CALLED_TO_DOCK",
)


def add_shipment_to_queue(
    shipment_id: str,
    queue_state: str,
) -> dict:

    # Step 1: Validate shipment ID.
    if not shipment_id or not shipment_id.strip():
        raise ValueError("Shipment ID cannot be empty.")

    shipment_id = shipment_id.strip()

    # Step 2: Validate queue state.
    if not queue_state or not queue_state.strip():
        raise ValueError("Queue state is required.")

    queue_state = queue_state.strip().upper()

    if queue_state not in VALID_WAITING_STATES:
        raise ValueError(
            "Invalid queue state. Expected a valid waiting state."
        )

    connection = None

    try:
        connection = get_connection()
        connection.execute("BEGIN IMMEDIATE")

        # Step 3: Retrieve check-in and shipment details.
        checkin = connection.execute(
            """
            SELECT
                fc.checkin_id,
                fc.shipment_id,
                fc.facility_id,
                fc.queue_state,
                fc.gate_in_ts,
                s.current_status
            FROM facility_checkins fc
            JOIN shipments s
                ON s.shipment_id = fc.shipment_id
            WHERE fc.shipment_id = ?
            """,
            (shipment_id,),
        ).fetchone()

        if checkin is None:
            raise ValueError(
                "Gate check-in is required before queue entry."
            )

        # Step 4: Prevent duplicate queue entry.
        if checkin["queue_state"] != "NOT_QUEUED":
            raise ValueError(
                "Shipment is already queued or has progressed "
                "beyond queue entry."
            )

        # Step 5: Validate shipment status.
        if checkin["current_status"] != "AT_GATE":
            raise ValueError(
                "Shipment must be at the gate before queue entry."
            )

        facility_id = checkin["facility_id"]

        # Step 6: Calculate next FIFO queue position.
        placeholders = ",".join(
            "?" for _ in ACTIVE_QUEUE_STATES
        )

        result = connection.execute(
            f"""
            SELECT
                COALESCE(MAX(queue_position), 0) AS max_position
            FROM facility_checkins
            WHERE facility_id = ?
              AND queue_state IN ({placeholders})
            """,
            (facility_id, *ACTIVE_QUEUE_STATES),
        ).fetchone()

        next_position = result["max_position"] + 1

        # Step 7: Record queue entry timestamp.
        entered_at = datetime.now().astimezone().isoformat()

        # Step 8: Update facility check-in record.
        connection.execute(
            """
            UPDATE facility_checkins
            SET
                yard_queue_enter_ts = ?,
                queue_state = ?,
                queue_position = ?,
                updated_at = ?
            WHERE shipment_id = ?
              AND queue_state = 'NOT_QUEUED'
            """,
            (
                entered_at,
                queue_state,
                next_position,
                entered_at,
                shipment_id,
            ),
        )

        if connection.execute(
            "SELECT changes()"
        ).fetchone()[0] != 1:
            raise ValueError(
                "Queue entry could not be completed."
            )

        # Step 9: Update shipment operational status.
        connection.execute(
            """
            UPDATE shipments
            SET
                current_status = 'WAITING',
                updated_at = ?
            WHERE shipment_id = ?
            """,
            (entered_at, shipment_id),
        )

        # Step 10: Commit both updates together.
        connection.commit()

        logger.info(
            "Shipment %s entered facility queue at position %s.",
            shipment_id,
            next_position,
        )

        return {
            "shipment_id": shipment_id,
            "facility_id": facility_id,
            "queue_state": queue_state,
            "queue_position": next_position,
            "yard_queue_enter_ts": entered_at,
            "shipment_status": "WAITING",
        }

    except ValueError:
        if connection is not None:
            connection.rollback()
        raise

    except sqlite3.Error:
        if connection is not None:
            connection.rollback()

        logger.exception(
            "Database error while adding shipment %s to queue.",
            shipment_id,
        )
        raise

    except Exception:
        if connection is not None:
            connection.rollback()

        logger.exception(
            "Unexpected queue entry error for shipment %s.",
            shipment_id,
        )
        raise

    finally:
        if connection is not None:
            connection.close()


def get_facility_queue(
    facility_id: str,
) -> list[dict]:

    # Step 1: Validate facility ID.
    if not facility_id or not facility_id.strip():
        raise ValueError("Facility ID cannot be empty.")

    facility_id = facility_id.strip()

    connection = None

    try:
        connection = get_connection()

        # Step 2: Retrieve current queue.
        rows = connection.execute(
            """
            SELECT *
            FROM v_current_facility_queue
            WHERE facility_id = ?
            ORDER BY
                queue_position ASC,
                gate_in_ts ASC
            """,
            (facility_id,),
        ).fetchall()

        # Step 3: Convert SQLite rows to dictionaries.
        return [
            dict(row)
            for row in rows
        ]

    except Exception:
        logger.exception(
            "Unable to retrieve queue for facility %s.",
            facility_id,
        )
        raise

    finally:
        if connection is not None:
            connection.close()

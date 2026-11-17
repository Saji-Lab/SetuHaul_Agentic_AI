
import logging
import sqlite3
import uuid

from datetime import datetime

from database.connection import get_connection

logger = logging.getLogger(__name__)


VALID_SOURCE_TYPES = {
    "ORIGINAL_PLAN",
    "DRIVER_DECLARED",
    "OPERATIONS_OVERRIDE",
    "WAREHOUSE_ESTIMATE",
}

VALID_CONFIDENCE_CODES = {
    "LOW",
    "MEDIUM",
    "HIGH",
}

VALID_DELAY_REASONS = {
    "TRAFFIC",
    "BREAKDOWN",
    "WEATHER",
    "LATE_DEPARTURE",
    "LOADING_DELAY",
    "ROUTE_ISSUE",
    "OTHER",
}


def record_eta_update(
    shipment_id: str,
    source_type: str,
    declared_eta_ts: str,
    confidence_code: str = "MEDIUM",
    reported_by_driver_id: str | None = None,
    delay_reason_code: str | None = None,
    note: str | None = None,
) -> dict:

    # 1. Validate mandatory shipment ID
    if not shipment_id or not shipment_id.strip():
        raise ValueError("Shipment ID is required.")

    shipment_id = shipment_id.strip()

    # 2. Validate ETA source
    if source_type not in VALID_SOURCE_TYPES:
        raise ValueError("Invalid ETA source type.")

    # 3. Validate confidence
    if confidence_code not in VALID_CONFIDENCE_CODES:
        raise ValueError("Invalid ETA confidence code.")

    # 4. Validate delay reason
    if (
        delay_reason_code is not None
        and delay_reason_code not in VALID_DELAY_REASONS
    ):
        raise ValueError("Invalid delay reason code.")

    # 5. Validate ETA timestamp
    try:
        eta_datetime = datetime.fromisoformat(declared_eta_ts)
    except (ValueError, TypeError):
        raise ValueError("ETA must be a valid ISO-8601 timestamp.")

    if eta_datetime.tzinfo is None or eta_datetime.utcoffset() is None:
        raise ValueError(
            "ETA timestamp must include a timezone."
        )

    # 6. Validate driver identity for driver-declared ETA
    if source_type == "DRIVER_DECLARED":

        if (
            not reported_by_driver_id
            or not reported_by_driver_id.strip()
        ):
            raise ValueError(
                "Driver ID is required for a driver-declared ETA."
            )

        reported_by_driver_id = reported_by_driver_id.strip()

    connection = None

    try:
        # 7. Open database transaction
        connection = get_connection()
        connection.execute("BEGIN IMMEDIATE")

        # 8. Verify shipment exists
        shipment = connection.execute(
            """
            SELECT driver_id
            FROM shipments
            WHERE shipment_id = ?
            """,
            (shipment_id,),
        ).fetchone()

        if shipment is None:
            raise ValueError("Shipment does not exist.")

        # 9. Verify assigned driver
        if source_type == "DRIVER_DECLARED":

            if reported_by_driver_id != shipment["driver_id"]:
                raise ValueError(
                    "Reported driver does not match the assigned driver."
                )

        # 10. Generate unique ETA record ID
        eta_update_id = (
            f"ETA-{uuid.uuid4().hex[:12].upper()}"
        )

        created_at = datetime.now().astimezone().isoformat(
            timespec="seconds"
        )

        # 11. Insert a new ETA record
        connection.execute(
            """
            INSERT INTO eta_updates (
                eta_update_id,
                shipment_id,
                source_type,
                reported_by_driver_id,
                declared_eta_ts,
                confidence_code,
                delay_reason_code,
                note,
                created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                eta_update_id,
                shipment_id,
                source_type,
                reported_by_driver_id,
                eta_datetime.isoformat(),
                confidence_code,
                delay_reason_code,
                note.strip() if note and note.strip() else None,
                created_at,
            ),
        )

        # 12. Commit transaction
        connection.commit()

        logger.info(
            "ETA update recorded for shipment %s.",
            shipment_id,
        )

        return {
            "eta_update_id": eta_update_id,
            "shipment_id": shipment_id,
            "source_type": source_type,
            "declared_eta_ts": eta_datetime.isoformat(),
            "confidence_code": confidence_code,
            "created_at": created_at,
        }

    except ValueError:
        if connection is not None:
            connection.rollback()
        raise

    except sqlite3.Error:
        if connection is not None:
            connection.rollback()

        logger.exception(
            "Database error recording ETA for shipment %s.",
            shipment_id,
        )
        raise

    finally:
        if connection is not None:
            connection.close()


def get_eta_history(
    shipment_id: str,
) -> list[dict]:

    # 1. Validate shipment ID
    if not shipment_id or not shipment_id.strip():
        raise ValueError("Shipment ID is required.")

    shipment_id = shipment_id.strip()

    connection = None

    try:
        connection = get_connection()

        # 2. Retrieve all ETA records
        rows = connection.execute(
            """
            SELECT
                eta_update_id,
                shipment_id,
                source_type,
                reported_by_driver_id,
                declared_eta_ts,
                confidence_code,
                delay_reason_code,
                note,
                created_at
            FROM eta_updates
            WHERE shipment_id = ?
            ORDER BY created_at DESC, eta_update_id DESC
            """,
            (shipment_id,),
        ).fetchall()

        # 3. Convert SQLite rows into dictionaries
        return [
            dict(row)
            for row in rows
        ]

    except sqlite3.Error:
        logger.exception(
            "Unable to retrieve ETA history for shipment %s.",
            shipment_id,
        )
        raise

    finally:
        if connection is not None:
            connection.close()

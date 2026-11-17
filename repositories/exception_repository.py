
import logging
import sqlite3
import uuid

from datetime import datetime

from database.connection import get_connection

logger = logging.getLogger(__name__)


VALID_EXCEPTION_TYPES = {
    "DELAY",
    "BREAKDOWN",
    "TRAFFIC",
    "WEATHER",
    "EARLY_ARRIVAL",
    "DOCK_UNAVAILABLE",
    "UNKNOWN",
}

VALID_SEVERITY_CODES = {
    "LOW",
    "MEDIUM",
    "HIGH",
    "CRITICAL",
}

VALID_EXCEPTION_STATUSES = {
    "OPEN",
    "NEEDS_INFORMATION",
    "SLOT_OPTIONS_SHARED",
    "WAITING_CONFIRMATION",
    "RESOLVED",
    "ESCALATED",
    "DUPLICATE",
    "CANCELLED",
}


def _validate_optional_timestamp(value: str | None, field_name: str):
    if value is None:
        return

    try:
        parsed_value = datetime.fromisoformat(value)
    except (ValueError, TypeError):
        raise ValueError(
            f"{field_name} must be a valid ISO-8601 timestamp."
        )

    if (
        parsed_value.tzinfo is None
        or parsed_value.utcoffset() is None
    ):
        raise ValueError(
            f"{field_name} must include a timezone."
        )


def record_driver_exception(
    driver_id: str,
    thread_id: str,
    exception_type: str,
    description: str,
    shipment_id: str | None = None,
    reported_at: str | None = None,
    reported_delay_min: int | None = None,
    declared_eta_ts: str | None = None,
    earliest_acceptable_ts: str | None = None,
    latest_acceptable_ts: str | None = None,
    severity_code: str = "MEDIUM",
    exception_status: str = "OPEN",
    dedupe_key: str | None = None,
) -> dict:

    # 1. Validate mandatory fields
    if not driver_id or not driver_id.strip():
        raise ValueError("Driver ID is required.")

    if not thread_id or not thread_id.strip():
        raise ValueError("Thread ID is required.")

    if not description or not description.strip():
        raise ValueError("Exception description is required.")

    driver_id = driver_id.strip()
    thread_id = thread_id.strip()
    description = description.strip()

    if shipment_id:
        shipment_id = shipment_id.strip()

    # 2. Validate enumerated values
    if exception_type not in VALID_EXCEPTION_TYPES:
        raise ValueError("Invalid exception type.")

    if severity_code not in VALID_SEVERITY_CODES:
        raise ValueError("Invalid severity code.")

    if exception_status not in VALID_EXCEPTION_STATUSES:
        raise ValueError("Invalid exception status.")

    # 3. Validate delay duration
    if (
        reported_delay_min is not None
        and reported_delay_min < 0
    ):
        raise ValueError("Reported delay cannot be negative.")

    # 4. Validate timestamps
    if reported_at is None:
        reported_at = datetime.now().astimezone().isoformat(
            timespec="seconds"
        )

    _validate_optional_timestamp(reported_at, "Reported time")
    _validate_optional_timestamp(declared_eta_ts, "Declared ETA")
    _validate_optional_timestamp(
        earliest_acceptable_ts,
        "Earliest acceptable time",
    )
    _validate_optional_timestamp(
        latest_acceptable_ts,
        "Latest acceptable time",
    )

    # 5. Validate acceptable time range
    if earliest_acceptable_ts and latest_acceptable_ts:
        earliest = datetime.fromisoformat(earliest_acceptable_ts)
        latest = datetime.fromisoformat(latest_acceptable_ts)

        if earliest.utcoffset() != latest.utcoffset():
            raise ValueError(
                "Acceptable time range must use matching timezones."
            )

        if latest < earliest:
            raise ValueError(
                "Latest acceptable time cannot be before earliest time."
            )

    connection = None

    try:
        connection = get_connection()
        connection.execute("BEGIN IMMEDIATE")

        # 6. Verify driver exists
        driver = connection.execute(
            """
            SELECT driver_id
            FROM drivers
            WHERE driver_id = ?
            """,
            (driver_id,),
        ).fetchone()

        if driver is None:
            raise ValueError("Driver does not exist.")

        # 7. Verify conversation thread and ownership
        thread = connection.execute(
            """
            SELECT driver_id, shipment_id
            FROM chat_threads
            WHERE thread_id = ?
            """,
            (thread_id,),
        ).fetchone()

        if thread is None:
            raise ValueError("Conversation thread does not exist.")

        if thread["driver_id"] != driver_id:
            raise ValueError(
                "Thread does not belong to the specified driver."
            )

        if shipment_id:
            if (
                thread["shipment_id"] is not None
                and thread["shipment_id"] != shipment_id
            ):
                raise ValueError(
                    "Shipment does not match the conversation thread."
                )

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

            if shipment["driver_id"] != driver_id:
                raise ValueError(
                    "Shipment is not assigned to the specified driver."
                )

        # 8. Prevent duplicate exception creation
        if dedupe_key:
            existing = connection.execute(
                """
                SELECT exception_id, shipment_id, driver_id,
                       thread_id, exception_type, exception_status
                FROM driver_exceptions
                WHERE dedupe_key = ?
                LIMIT 1
                """,
                (dedupe_key.strip(),),
            ).fetchone()

            if existing is not None:
                connection.rollback()

                return {
                    "duplicate": True,
                    "message": "An exception with this dedupe key already exists.",
                    "data": dict(existing),
                }

        # 9. Generate exception ID
        exception_id = (
            f"EXC-{uuid.uuid4().hex[:12].upper()}"
        )

        # 10. Insert exception
        connection.execute(
            """
            INSERT INTO driver_exceptions (
                exception_id,
                shipment_id,
                driver_id,
                thread_id,
                exception_type,
                reported_at,
                reported_delay_min,
                declared_eta_ts,
                earliest_acceptable_ts,
                latest_acceptable_ts,
                severity_code,
                exception_status,
                description,
                dedupe_key
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                exception_id,
                shipment_id,
                driver_id,
                thread_id,
                exception_type,
                reported_at,
                reported_delay_min,
                declared_eta_ts,
                earliest_acceptable_ts,
                latest_acceptable_ts,
                severity_code,
                exception_status,
                description,
                dedupe_key.strip() if dedupe_key else None,
            ),
        )

        connection.commit()

        logger.info(
            "Driver exception %s recorded for driver %s.",
            exception_id,
            driver_id,
        )

        return {
            "duplicate": False,
            "message": "Driver exception recorded successfully.",
            "data": {
                "exception_id": exception_id,
                "shipment_id": shipment_id,
                "driver_id": driver_id,
                "thread_id": thread_id,
                "exception_type": exception_type,
                "severity_code": severity_code,
                "exception_status": exception_status,
            },
        }

    except ValueError:
        if connection is not None:
            connection.rollback()
        raise

    except sqlite3.Error:
        if connection is not None:
            connection.rollback()

        logger.exception(
            "Unable to record driver exception for driver %s.",
            driver_id,
        )
        raise

    finally:
        if connection is not None:
            connection.close()


def get_exception_by_id(exception_id: str) -> dict | None:

    if not exception_id or not exception_id.strip():
        raise ValueError("Exception ID is required.")

    connection = None

    try:
        connection = get_connection()

        row = connection.execute(
            """
            SELECT *
            FROM driver_exceptions
            WHERE exception_id = ?
            """,
            (exception_id.strip(),),
        ).fetchone()

        return dict(row) if row else None

    except sqlite3.Error:
        logger.exception(
            "Unable to retrieve exception %s.",
            exception_id,
        )
        raise

    finally:
        if connection is not None:
            connection.close()


def get_exceptions_by_shipment(
    shipment_id: str,
) -> list[dict]:

    if not shipment_id or not shipment_id.strip():
        raise ValueError("Shipment ID is required.")

    connection = None

    try:
        connection = get_connection()

        rows = connection.execute(
            """
            SELECT *
            FROM driver_exceptions
            WHERE shipment_id = ?
            ORDER BY reported_at DESC, exception_id DESC
            """,
            (shipment_id.strip(),),
        ).fetchall()

        return [dict(row) for row in rows]

    except sqlite3.Error:
        logger.exception(
            "Unable to retrieve exceptions for shipment %s.",
            shipment_id,
        )
        raise

    finally:
        if connection is not None:
            connection.close()

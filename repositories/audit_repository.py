
import json
import logging
import uuid
from datetime import datetime
from typing import Any

from database.connection import get_connection

logger = logging.getLogger(__name__)


def record_audit_event(
    shipment_id: str,
    event_type: str,
    performed_by: str,
    actor_role: str | None = None,
    approval_request_id: str | None = None,
    previous_value: dict[str, Any] | None = None,
    new_value: dict[str, Any] | None = None,
    event_details: dict[str, Any] | None = None,
    correlation_id: str | None = None,
) -> dict:

    if not shipment_id or not shipment_id.strip():
        raise ValueError("Shipment ID cannot be empty.")

    if not event_type or not event_type.strip():
        raise ValueError("Event type cannot be empty.")

    if not performed_by or not performed_by.strip():
        raise ValueError("Performed by cannot be empty.")

    audit_event_id = str(uuid.uuid4())
    event_timestamp = datetime.now().astimezone().isoformat()

    query = """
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
    """

    connection = None

    try:
        connection = get_connection()

        connection.execute(
            query,
            (
                audit_event_id,
                shipment_id.strip(),
                approval_request_id,
                event_type.strip(),
                performed_by.strip(),
                actor_role,
                json.dumps(previous_value) if previous_value is not None else None,
                json.dumps(new_value) if new_value is not None else None,
                json.dumps(event_details) if event_details is not None else None,
                correlation_id,
                event_timestamp,
            ),
        )

        connection.commit()

        logger.info(
            "Audit event recorded: %s for shipment %s",
            event_type,
            shipment_id,
        )

        return {
            "audit_event_id": audit_event_id,
            "shipment_id": shipment_id,
            "event_type": event_type,
            "event_timestamp": event_timestamp,
        }

    except Exception:
        if connection is not None:
            connection.rollback()

        logger.exception(
            "Failed to record audit event for shipment %s",
            shipment_id,
        )
        raise

    finally:
        if connection is not None:
            connection.close()


def get_audit_events_by_shipment(
    shipment_id: str,
) -> list[dict]:

    if not shipment_id or not shipment_id.strip():
        raise ValueError("Shipment ID cannot be empty.")

    connection = None

    try:
        connection = get_connection()

        cursor = connection.execute(
            """
            SELECT *
            FROM audit_events
            WHERE shipment_id = ?
            ORDER BY event_timestamp DESC
            """,
            (shipment_id.strip(),),
        )

        records = []

        for row in cursor.fetchall():
            record = dict(row)

            record["previous_value"] = (
                json.loads(record.pop("previous_value_json"))
                if record["previous_value_json"] is not None
                else None
            )

            record["new_value"] = (
                json.loads(record.pop("new_value_json"))
                if record["new_value_json"] is not None
                else None
            )

            record["event_details"] = (
                json.loads(record.pop("event_details_json"))
                if record["event_details_json"] is not None
                else None
            )

            records.append(record)

        return records

    except Exception:
        logger.exception(
            "Failed to retrieve audit events for shipment %s",
            shipment_id,
        )
        raise

    finally:
        if connection is not None:
            connection.close()

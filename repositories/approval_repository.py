
import json
import logging
import sqlite3
import uuid
from datetime import datetime
from typing import Any

from database.connection import get_connection

logger = logging.getLogger(__name__)


def _current_timestamp() -> str:
    return datetime.now().astimezone().isoformat()


def create_approval_request(
    shipment_id: str,
    requested_action: str,
    proposed_slot_id: str | None,
    request_reason: str,
    risk_level: str,
    request_context: dict[str, Any],
    requested_by: str,
    expires_at: str | None = None,
) -> dict:

    if not shipment_id or not shipment_id.strip():
        raise ValueError("Shipment ID cannot be empty.")

    if not requested_by or not requested_by.strip():
        raise ValueError("Requested by cannot be empty.")

    if not request_reason or not request_reason.strip():
        raise ValueError("Request reason cannot be empty.")

    approval_request_id = str(uuid.uuid4())
    requested_at = _current_timestamp()

    query = """
        INSERT INTO approval_requests (
            approval_request_id,
            shipment_id,
            requested_action,
            proposed_slot_id,
            request_reason,
            risk_level,
            approval_status,
            request_context_json,
            requested_by,
            requested_at,
            expires_at
        )
        VALUES (?, ?, ?, ?, ?, ?, 'PENDING', ?, ?, ?, ?)
    """

    connection = None

    try:
        connection = get_connection()

        connection.execute(
            query,
            (
                approval_request_id,
                shipment_id.strip(),
                requested_action,
                proposed_slot_id,
                request_reason.strip(),
                risk_level,
                json.dumps(request_context),
                requested_by.strip(),
                requested_at,
                expires_at,
            ),
        )

        connection.commit()

        logger.info(
            "Approval request created: %s for shipment %s",
            approval_request_id,
            shipment_id,
        )

        return {
            "approval_request_id": approval_request_id,
            "shipment_id": shipment_id,
            "approval_status": "PENDING",
            "requested_at": requested_at,
        }

    except Exception:
        if connection is not None:
            connection.rollback()

        logger.exception(
            "Failed to create approval request for shipment %s",
            shipment_id,
        )
        raise

    finally:
        if connection is not None:
            connection.close()


def get_approval_request(
    approval_request_id: str,
) -> dict | None:

    if not approval_request_id or not approval_request_id.strip():
        raise ValueError("Approval request ID cannot be empty.")

    connection = None

    try:
        connection = get_connection()

        cursor = connection.execute(
            """
            SELECT *
            FROM approval_requests
            WHERE approval_request_id = ?
            """,
            (approval_request_id.strip(),),
        )

        result = cursor.fetchone()

        if result is None:
            return None

        record = dict(result)
        record["request_context"] = json.loads(
            record.pop("request_context_json")
        )

        return record

    except Exception:
        logger.exception(
            "Failed to retrieve approval request: %s",
            approval_request_id,
        )
        raise

    finally:
        if connection is not None:
            connection.close()


def get_pending_approval_requests() -> list[dict]:

    connection = None

    try:
        connection = get_connection()

        cursor = connection.execute(
            """
            SELECT *
            FROM approval_requests
            WHERE approval_status = 'PENDING'
            ORDER BY requested_at ASC
            """
        )

        records = []

        for row in cursor.fetchall():
            record = dict(row)
            record["request_context"] = json.loads(
                record.pop("request_context_json")
            )
            records.append(record)

        return records

    except Exception:
        logger.exception(
            "Failed to retrieve pending approval requests."
        )
        raise

    finally:
        if connection is not None:
            connection.close()


def update_approval_status(
    approval_request_id: str,
    decision: str,
    reviewed_by: str,
    review_comments: str | None = None,
) -> dict:

    if not approval_request_id or not approval_request_id.strip():
        raise ValueError("Approval request ID cannot be empty.")

    if not reviewed_by or not reviewed_by.strip():
        raise ValueError("Reviewed by cannot be empty.")

    if decision not in {"APPROVED", "REJECTED"}:
        raise ValueError(
            "Decision must be APPROVED or REJECTED."
        )

    reviewed_at = _current_timestamp()

    query = """
        UPDATE approval_requests
        SET
            approval_status = ?,
            reviewed_by = ?,
            reviewed_at = ?,
            review_comments = ?
        WHERE approval_request_id = ?
          AND approval_status = 'PENDING'
    """

    connection = None

    try:
        connection = get_connection()

        cursor = connection.execute(
            query,
            (
                decision,
                reviewed_by.strip(),
                reviewed_at,
                review_comments,
                approval_request_id.strip(),
            ),
        )

        if cursor.rowcount == 0:
            connection.rollback()

            raise ValueError(
                "Approval request does not exist or is no longer pending."
            )

        connection.commit()

        logger.info(
            "Approval request %s marked %s by %s",
            approval_request_id,
            decision,
            reviewed_by,
        )

        return {
            "approval_request_id": approval_request_id,
            "approval_status": decision,
            "reviewed_by": reviewed_by,
            "reviewed_at": reviewed_at,
        }

    except Exception:
        if connection is not None:
            connection.rollback()

        logger.exception(
            "Failed to update approval request: %s",
            approval_request_id,
        )
        raise

    finally:
        if connection is not None:
            connection.close()

import logging
import sqlite3

from database.connection import get_connection

logger = logging.getLogger(__name__)

ELIGIBLE_CHAT_SHIPMENT_STATUSES = {
    "ASSIGNED",
    "IN_TRANSIT",
    "AT_GATE",
    "WAITING",
    "IN_DOCK",
}


def get_active_shipments_for_driver(driver_id: str) -> list[dict]:
    """
    Retrieve shipments eligible for Driver Chat.

    Driver identity must come from the authenticated application user.
    """

    if not isinstance(driver_id, str) or not driver_id.strip():
        raise ValueError("Driver ID is required.")

    driver_id = driver_id.strip()

    connection = None

    try:
        connection = get_connection()

        placeholders = ", ".join(
            "?" for _ in ELIGIBLE_CHAT_SHIPMENT_STATUSES
        )

        rows = connection.execute(
            f"""
            SELECT
                shipment_id,
                order_reference,
                origin_city,
                destination_facility_id,
                current_status,
                latest_eta_ts,
                original_eta_ts
            FROM shipments
            WHERE driver_id = ?
              AND current_status IN ({placeholders})
            ORDER BY planned_departure_ts, shipment_id
            """,
            (
                driver_id,
                *sorted(ELIGIBLE_CHAT_SHIPMENT_STATUSES),
            ),
        ).fetchall()

        return [dict(row) for row in rows]

    except sqlite3.Error:
        logger.exception(
            "Unable to retrieve eligible shipments for driver %s.",
            driver_id,
        )
        raise

    finally:
        if connection is not None:
            connection.close()

def get_or_create_shipment_conversation(
    driver_id: str,
    shipment_id: str,
) -> dict:
    """
    Retrieve an existing active shipment conversation or create one.

    Driver and shipment ownership and current shipment eligibility
    are checked inside the same database transaction.
    """

    import uuid
    from datetime import datetime

    if not isinstance(driver_id, str) or not driver_id.strip():
        raise ValueError("Driver ID is required.")

    if not isinstance(shipment_id, str) or not shipment_id.strip():
        raise ValueError("Shipment ID is required.")

    driver_id = driver_id.strip()
    shipment_id = shipment_id.strip()

    connection = None

    try:
        connection = get_connection()
        connection.execute("BEGIN IMMEDIATE")

        # 1. Verify shipment assignment and current eligibility.
        shipment = connection.execute(
            """
            SELECT shipment_id, driver_id, current_status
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

        if shipment["current_status"] not in ELIGIBLE_CHAT_SHIPMENT_STATUSES:
            raise ValueError(
                "Shipment is not eligible for Driver Chat."
            )

        # 2. Find an existing active conversation.
        active_statuses = (
            "OPEN",
            "WAITING_FOR_DRIVER",
            "WAITING_FOR_WAREHOUSE",
            "ESCALATED",
        )

        placeholders = ", ".join("?" for _ in active_statuses)

        existing = connection.execute(
            f"""
            SELECT
                thread_id,
                driver_id,
                shipment_id,
                opened_at,
                closed_at,
                thread_status,
                thread_intent
            FROM chat_threads
            WHERE driver_id = ?
              AND shipment_id = ?
              AND thread_status IN ({placeholders})
            ORDER BY opened_at ASC, thread_id ASC
            LIMIT 1
            """,
            (driver_id, shipment_id, *active_statuses),
        ).fetchone()

        if existing is not None:
            connection.commit()

            return {
                "created": False,
                "conversation": dict(existing),
            }

        # 3. Create a new shipment-specific conversation.
        thread_id = f"THR-{uuid.uuid4().hex[:12].upper()}"
        opened_at = datetime.now().astimezone().isoformat()

        connection.execute(
            """
            INSERT INTO chat_threads (
                thread_id,
                driver_id,
                shipment_id,
                opened_at,
                closed_at,
                thread_status,
                thread_intent
            )
            VALUES (?, ?, ?, ?, NULL, 'OPEN', 'UNKNOWN')
            """,
            (
                thread_id,
                driver_id,
                shipment_id,
                opened_at,
            ),
        )

        connection.commit()

        logger.info(
            "Chat conversation %s created for shipment %s.",
            thread_id,
            shipment_id,
        )

        return {
            "created": True,
            "conversation": {
                "thread_id": thread_id,
                "driver_id": driver_id,
                "shipment_id": shipment_id,
                "opened_at": opened_at,
                "closed_at": None,
                "thread_status": "OPEN",
                "thread_intent": "UNKNOWN",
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
            "Unable to retrieve or create conversation for shipment %s.",
            shipment_id,
        )
        raise

    finally:
        if connection is not None:
            connection.close()


def get_messages_for_conversation(
    driver_id: str,
    thread_id: str,
) -> list[dict]:
    """
    Retrieve messages for an active shipment conversation.

    Revalidates driver ownership and shipment eligibility
    before allowing access to conversation history.
    """

    if not isinstance(driver_id, str) or not driver_id.strip():
        raise ValueError("Driver ID is required.")

    if not isinstance(thread_id, str) or not thread_id.strip():
        raise ValueError("Conversation ID is required.")

    driver_id = driver_id.strip()
    thread_id = thread_id.strip()

    connection = None

    try:
        connection = get_connection()

        # 1. Validate conversation ownership and shipment eligibility.
        conversation = connection.execute(
            """
            SELECT
                ct.thread_id,
                ct.driver_id,
                ct.shipment_id,
                ct.thread_status,
                s.current_status
            FROM chat_threads ct
            INNER JOIN shipments s
                ON s.shipment_id = ct.shipment_id
            WHERE ct.thread_id = ?
            AND ct.driver_id = ?
            AND s.driver_id = ?
            """,
            (thread_id, driver_id, driver_id),
        ).fetchone()

        if conversation is None:
            raise ValueError(
                "Conversation does not exist or access is denied."
            )

        if conversation["current_status"] not in ELIGIBLE_CHAT_SHIPMENT_STATUSES:
            raise ValueError(
                "Shipment is no longer eligible for Driver Chat."
            )

        if conversation["thread_status"] not in {
            "OPEN",
            "WAITING_FOR_DRIVER",
            "WAITING_FOR_WAREHOUSE",
            "ESCALATED",
        }:
            raise ValueError(
                "Conversation is no longer active."
            )

        # 2. Retrieve messages in chronological order.
        rows = connection.execute(
            """
            SELECT
                chat_message_id,
                thread_id,
                sender_type,
                sender_reference,
                message_text,
                message_ts,
                parsed_intent,
                extracted_eta_ts,
                requires_human_review
            FROM chat_messages
            WHERE thread_id = ?
            ORDER BY message_ts ASC, chat_message_id ASC
            """,
            (thread_id,),
        ).fetchall()

        return [dict(row) for row in rows]

    except ValueError:
        raise

    except sqlite3.Error:
        logger.exception(
            "Unable to retrieve messages for conversation %s.",
            thread_id,
        )
        raise

    finally:
        if connection is not None:
            connection.close()


def save_chat_message(
    driver_id: str,
    thread_id: str,
    message_text: str,
    external_message_id: str | None = None,
) -> dict:
    """
    Persist a driver message after validating current shipment assignment.

    The authenticated driver identity must be supplied by FastAPI,
    never by the frontend or the LLM.
    """

    import uuid
    from datetime import datetime

    if not isinstance(driver_id, str) or not driver_id.strip():
        raise ValueError("Driver ID is required.")

    if not isinstance(thread_id, str) or not thread_id.strip():
        raise ValueError("Conversation ID is required.")

    if not isinstance(message_text, str) or not message_text.strip():
        raise ValueError("Message text is required.")

    message_text = message_text.strip()

    if len(message_text) > 4000:
        raise ValueError("Message cannot exceed 4000 characters.")

    if external_message_id is not None:
        if not isinstance(external_message_id, str) or not external_message_id.strip():
            raise ValueError("External message ID cannot be blank.")
        external_message_id = external_message_id.strip()

    driver_id = driver_id.strip()
    thread_id = thread_id.strip()

    connection = None

    try:
        connection = get_connection()
        connection.execute("BEGIN IMMEDIATE")

        # Validate conversation ownership, shipment assignment,
        # shipment eligibility and active conversation status.
        conversation = connection.execute(
            """
            SELECT
                ct.thread_id,
                ct.shipment_id,
                ct.thread_status,
                s.current_status
            FROM chat_threads ct
            INNER JOIN shipments s
                ON s.shipment_id = ct.shipment_id
            WHERE ct.thread_id = ?
              AND ct.driver_id = ?
              AND s.driver_id = ?
            """,
            (thread_id, driver_id, driver_id),
        ).fetchone()

        if conversation is None:
            raise ValueError(
                "Conversation does not exist or access is denied."
            )

        if conversation["current_status"] not in ELIGIBLE_CHAT_SHIPMENT_STATUSES:
            raise ValueError(
                "Shipment is no longer eligible for Driver Chat."
            )

        if conversation["thread_status"] not in {
            "OPEN",
            "WAITING_FOR_DRIVER",
            "WAITING_FOR_WAREHOUSE",
            "ESCALATED",
        }:
            raise ValueError("Conversation is no longer active.")

        # Idempotency: return the existing message for a repeated request.
        if external_message_id:
            existing = connection.execute(
                """
                SELECT
                    chat_message_id,
                    thread_id,
                    sender_type,
                    sender_reference,
                    message_text,
                    message_ts,
                    external_message_id,
                    is_duplicate
                FROM chat_messages
                WHERE thread_id = ?
                  AND sender_type = 'DRIVER'
                  AND external_message_id = ?
                LIMIT 1
                """,
                (thread_id, external_message_id),
            ).fetchone()

            if existing is not None:
                connection.commit()
                return {
                    "created": False,
                    "duplicate": True,
                    "message": dict(existing),
                }

        message_id = f"MSG-{uuid.uuid4().hex[:12].upper()}"
        message_ts = datetime.now().astimezone().isoformat(
            timespec="seconds"
        )

        connection.execute(
            """
            INSERT INTO chat_messages (
                chat_message_id,
                thread_id,
                sender_type,
                sender_reference,
                message_text,
                message_ts,
                external_message_id,
                is_duplicate,
                requires_human_review
            )
            VALUES (?, ?, 'DRIVER', ?, ?, ?, ?, 0, 0)
            """,
            (
                message_id,
                thread_id,
                driver_id,
                message_text,
                message_ts,
                external_message_id,
            ),
        )

        connection.commit()

        logger.info(
            "Driver chat message persisted for conversation %s.",
            thread_id,
        )

        return {
            "created": True,
            "duplicate": False,
            "message": {
                "chat_message_id": message_id,
                "thread_id": thread_id,
                "sender_type": "DRIVER",
                "sender_reference": driver_id,
                "message_text": message_text,
                "message_ts": message_ts,
                "external_message_id": external_message_id,
                "is_duplicate": 0,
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
            "Unable to persist driver chat message for conversation %s.",
            thread_id,
        )
        raise

    finally:
        if connection is not None:
            connection.close()


def get_authorized_conversation_context(
    driver_id: str,
    thread_id: str,
) -> dict:
    """
    Return trusted driver and shipment context for an active conversation.

    Driver identity must originate from authenticated backend context.
    Shipment identity is resolved from the database, never from the LLM.
    The latest driver message is retrieved from the database.
    """

    if not isinstance(driver_id, str) or not driver_id.strip():
        raise ValueError("Driver ID is required.")

    if not isinstance(thread_id, str) or not thread_id.strip():
        raise ValueError("Conversation ID is required.")

    driver_id = driver_id.strip()
    thread_id = thread_id.strip()

    connection = None

    try:
        connection = get_connection()

        conversation = connection.execute(
            """
            SELECT
                ct.thread_id,
                ct.driver_id,
                ct.shipment_id,
                ct.thread_status,
                s.current_status AS shipment_status,
                COALESCE(
                    (
                        SELECT cm.message_text
                        FROM chat_messages cm
                        WHERE cm.thread_id = ct.thread_id
                          AND cm.sender_type = 'DRIVER'
                        ORDER BY cm.message_ts DESC, cm.rowid DESC
                        LIMIT 1
                    ),
                    ''
                ) AS latest_driver_message
            FROM chat_threads ct
            INNER JOIN shipments s
                ON s.shipment_id = ct.shipment_id
            WHERE ct.thread_id = ?
              AND ct.driver_id = ?
              AND s.driver_id = ?
            """,
            (thread_id, driver_id, driver_id),
        ).fetchone()

        if conversation is None:
            raise ValueError(
                "Conversation does not exist or access is denied."
            )

        if conversation["shipment_status"] not in ELIGIBLE_CHAT_SHIPMENT_STATUSES:
            raise ValueError(
                "Shipment is no longer eligible for Driver Chat."
            )

        if conversation["thread_status"] not in {
            "OPEN",
            "WAITING_FOR_DRIVER",
            "WAITING_FOR_WAREHOUSE",
            "ESCALATED",
        }:
            raise ValueError(
                "Conversation is no longer active."
            )

        return {
            "driver_id": conversation["driver_id"],
            "thread_id": conversation["thread_id"],
            "shipment_id": conversation["shipment_id"],
            "shipment_status": conversation["shipment_status"],
            "thread_status": conversation["thread_status"],
            "latest_driver_message": conversation["latest_driver_message"],
        }

    except ValueError:
        raise

    except sqlite3.Error:
        logger.exception(
            "Unable to validate trusted context for conversation %s.",
            thread_id,
        )
        raise

    finally:
        if connection is not None:
            connection.close()

def save_agent_chat_message(
    driver_id: str,
    thread_id: str,
    message_text: str,
) -> dict:
    """Persist an AI response after revalidating the shipment conversation."""

    import uuid
    from datetime import datetime

    if not isinstance(message_text, str) or not message_text.strip():
        raise ValueError("Agent message text is required.")

    message_text = message_text.strip()

    if len(message_text) > 4000:
        raise ValueError("Agent message cannot exceed 4000 characters.")

    connection = None

    try:
        connection = get_connection()
        connection.execute("BEGIN IMMEDIATE")

        conversation = connection.execute(
            """
            SELECT
                ct.thread_id,
                ct.thread_status,
                s.current_status
            FROM chat_threads ct
            INNER JOIN shipments s
                ON s.shipment_id = ct.shipment_id
            WHERE ct.thread_id = ?
              AND ct.driver_id = ?
              AND s.driver_id = ?
            """,
            (thread_id, driver_id, driver_id),
        ).fetchone()

        if conversation is None:
            raise ValueError(
                "Conversation does not exist or access is denied."
            )

        if conversation["current_status"] not in ELIGIBLE_CHAT_SHIPMENT_STATUSES:
            raise ValueError("Shipment is no longer eligible for Driver Chat.")

        if conversation["thread_status"] not in {
            "OPEN",
            "WAITING_FOR_DRIVER",
            "WAITING_FOR_WAREHOUSE",
            "ESCALATED",
        }:
            raise ValueError("Conversation is no longer active.")

        message_id = f"MSG-{uuid.uuid4().hex[:12].upper()}"
        message_ts = datetime.now().astimezone().isoformat(
            timespec="seconds"
        )

        connection.execute(
            """
            INSERT INTO chat_messages (
                chat_message_id,
                thread_id,
                sender_type,
                sender_reference,
                message_text,
                message_ts,
                is_duplicate,
                requires_human_review
            )
            VALUES (?, ?, 'AGENT', 'SETUHAUL_AGENT', ?, ?, 0, 0)
            """,
            (
                message_id,
                thread_id,
                message_text,
                message_ts,
            ),
        )

        connection.commit()

        return {
            "created": True,
            "message": {
                "chat_message_id": message_id,
                "thread_id": thread_id,
                "sender_type": "AGENT",
                "sender_reference": "SETUHAUL_AGENT",
                "message_text": message_text,
                "message_ts": message_ts,
                "is_duplicate": 0,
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
            "Unable to persist agent response for conversation %s.",
            thread_id,
        )
        raise

    finally:
        if connection is not None:
            connection.close()

import sqlite3
import pytest

from database.connection import DB_PATH
from repositories import chat_repository


@pytest.fixture
def test_database(tmp_path, monkeypatch):

    test_db_path = tmp_path / "test_setuhaul.db"

    source = sqlite3.connect(DB_PATH)
    destination = sqlite3.connect(test_db_path)

    source.backup(destination)

    source.close()
    destination.close()

    def get_test_connection():
        connection = sqlite3.connect(
            test_db_path,
            timeout=10,
        )
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys = ON")
        return connection

    monkeypatch.setattr(
        chat_repository,
        "get_connection",
        get_test_connection,
    )

    return test_db_path


def test_driver_with_one_eligible_shipment(test_database):

    results = chat_repository.get_active_shipments_for_driver("DRV001")

    assert len(results) == 1
    assert results[0]["shipment_id"] == "SHP1017"
    assert results[0]["current_status"] == "IN_TRANSIT"


def test_driver_with_multiple_eligible_shipments(test_database):

    results = chat_repository.get_active_shipments_for_driver("DRV003")

    assert len(results) == 2
    assert {item["shipment_id"] for item in results} == {
        "SHP1003",
        "SHP1018",
    }


def test_driver_with_no_eligible_shipments(test_database):

    results = chat_repository.get_active_shipments_for_driver("DRV008")

    assert results == []


def test_empty_driver_id_rejected():

    with pytest.raises(ValueError, match="Driver ID is required"):
        chat_repository.get_active_shipments_for_driver("")


def test_whitespace_driver_id_rejected():

    with pytest.raises(ValueError, match="Driver ID is required"):
        chat_repository.get_active_shipments_for_driver("   ")

def test_existing_conversation_is_reused(test_database):

    result = chat_repository.get_or_create_shipment_conversation(
        "DRV006", "SHP1006"
    )

    assert result["created"] is False
    assert result["conversation"]["thread_id"] == "THR001"


def test_new_conversation_is_created(test_database):

    result = chat_repository.get_or_create_shipment_conversation(
        "DRV003", "SHP1018"
    )

    assert result["created"] is True
    assert result["conversation"]["driver_id"] == "DRV003"
    assert result["conversation"]["shipment_id"] == "SHP1018"
    assert result["conversation"]["thread_status"] == "OPEN"

def test_wrong_driver_cannot_access_shipment(test_database):

    with pytest.raises(ValueError, match="not assigned"):
        chat_repository.get_or_create_shipment_conversation(
            "DRV001", "SHP1006"
        )


def test_completed_shipment_cannot_open_chat(test_database):

    with pytest.raises(ValueError, match="not eligible"):
        chat_repository.get_or_create_shipment_conversation(
            "DRV001", "SHP1001"
        )


def test_cancelled_shipment_cannot_open_chat(test_database):

    with pytest.raises(ValueError, match="not eligible"):
        chat_repository.get_or_create_shipment_conversation(
            "DRV008", "SHP1008"
        )


def test_nonexistent_shipment_rejected(test_database):

    with pytest.raises(ValueError, match="does not exist"):
        chat_repository.get_or_create_shipment_conversation(
            "DRV001", "SHP9999"
        )

def test_messages_retrieved_in_chronological_order(test_database):

    messages = chat_repository.get_messages_for_conversation(
        "DRV006", "THR001"
    )

    assert len(messages) > 0
    assert all(message["thread_id"] == "THR001" for message in messages)

    timestamps = [message["message_ts"] for message in messages]

    assert timestamps == sorted(timestamps)


def test_wrong_driver_cannot_read_conversation(test_database):

    with pytest.raises(ValueError, match="access is denied"):
        chat_repository.get_messages_for_conversation(
            "DRV001", "THR001"
        )


def test_ineligible_shipment_cannot_read_messages(test_database):

    connection = sqlite3.connect(test_database)

    try:
        connection.execute(
            """
            UPDATE shipments
            SET current_status = 'COMPLETED'
            WHERE shipment_id = 'SHP1006'
            """
        )
        connection.commit()
    finally:
        connection.close()

    with pytest.raises(ValueError, match="no longer eligible"):
        chat_repository.get_messages_for_conversation(
            "DRV006", "THR001"
        )
def test_reassigned_driver_cannot_read_old_conversation(test_database):
    connection = sqlite3.connect(test_database)

    try:
        connection.execute(
            """
            UPDATE shipments
            SET driver_id = 'DRV003'
            WHERE shipment_id = 'SHP1006'
            """
        )
        connection.commit()
    finally:
        connection.close()

    with pytest.raises(ValueError, match="access is denied"):
        chat_repository.get_messages_for_conversation(
            "DRV006", "THR001"
        )


def test_driver_message_is_saved(test_database):
    result = chat_repository.save_chat_message(
        driver_id="DRV006",
        thread_id="THR001",
        message_text="My truck has broken down.",
        external_message_id="EXT-MSG-001",
    )

    assert result["created"] is True
    assert result["duplicate"] is False
    assert result["message"]["sender_type"] == "DRIVER"
    assert result["message"]["sender_reference"] == "DRV006"
    assert result["message"]["message_text"] == "My truck has broken down."


def test_duplicate_driver_message_is_not_inserted(test_database):
    first = chat_repository.save_chat_message(
        driver_id="DRV006",
        thread_id="THR001",
        message_text="Truck breakdown.",
        external_message_id="EXT-MSG-002",
    )

    second = chat_repository.save_chat_message(
        driver_id="DRV006",
        thread_id="THR001",
        message_text="Truck breakdown.",
        external_message_id="EXT-MSG-002",
    )

    assert first["created"] is True
    assert second["created"] is False
    assert second["duplicate"] is True
    assert (
        first["message"]["chat_message_id"]
        == second["message"]["chat_message_id"]
    )


def test_reassigned_driver_cannot_send_message(test_database):
    connection = sqlite3.connect(test_database)

    try:
        connection.execute(
            """
            UPDATE shipments
            SET driver_id = 'DRV003'
            WHERE shipment_id = 'SHP1006'
            """
        )
        connection.commit()
    finally:
        connection.close()

    with pytest.raises(ValueError, match="access is denied"):
        chat_repository.save_chat_message(
            driver_id="DRV006",
            thread_id="THR001",
            message_text="I need assistance.",
        )


def test_completed_shipment_cannot_accept_message(test_database):
    connection = sqlite3.connect(test_database)

    try:
        connection.execute(
            """
            UPDATE shipments
            SET current_status = 'COMPLETED'
            WHERE shipment_id = 'SHP1006'
            """
        )
        connection.commit()
    finally:
        connection.close()

    with pytest.raises(ValueError, match="no longer eligible"):
        chat_repository.save_chat_message(
            driver_id="DRV006",
            thread_id="THR001",
            message_text="Hello.",
        )


@pytest.mark.parametrize(
    "message_text",
    ["", "   ", "x" * 4001],
)
def test_invalid_driver_message_is_rejected(test_database, message_text):
    with pytest.raises(ValueError):
        chat_repository.save_chat_message(
            driver_id="DRV006",
            thread_id="THR001",
            message_text=message_text,
        )


def test_authorized_conversation_context_returns_trusted_ids(test_database):
    context = chat_repository.get_authorized_conversation_context(
        "DRV006", "THR001"
    )

    assert context["driver_id"] == "DRV006"
    assert context["thread_id"] == "THR001"
    assert context["shipment_id"] == "SHP1006"
    assert context["shipment_status"] in chat_repository.ELIGIBLE_CHAT_SHIPMENT_STATUSES
    assert context["thread_status"] == "OPEN"


def test_wrong_driver_cannot_get_authorized_context(test_database):
    with pytest.raises(ValueError, match="access is denied"):
        chat_repository.get_authorized_conversation_context(
            "DRV001", "THR001"
        )


def test_reassigned_driver_cannot_get_authorized_context(test_database):
    connection = sqlite3.connect(test_database)
    try:
        connection.execute(
            "UPDATE shipments SET driver_id = 'DRV003' WHERE shipment_id = 'SHP1006'"
        )
        connection.commit()
    finally:
        connection.close()

    with pytest.raises(ValueError, match="access is denied"):
        chat_repository.get_authorized_conversation_context(
            "DRV006", "THR001"
        )


def test_completed_shipment_cannot_get_authorized_context(test_database):
    connection = sqlite3.connect(test_database)
    try:
        connection.execute(
            "UPDATE shipments SET current_status = 'COMPLETED' WHERE shipment_id = 'SHP1006'"
        )
        connection.commit()
    finally:
        connection.close()

    with pytest.raises(ValueError, match="no longer eligible"):
        chat_repository.get_authorized_conversation_context(
            "DRV006", "THR001"
        )


def test_closed_conversation_cannot_get_authorized_context(test_database):
    connection = sqlite3.connect(test_database)
    try:
        connection.execute(
            "UPDATE chat_threads SET thread_status = 'CLOSED' WHERE thread_id = 'THR001'"
        )
        connection.commit()
    finally:
        connection.close()

    with pytest.raises(ValueError, match="no longer active"):
        chat_repository.get_authorized_conversation_context(
            "DRV006", "THR001"
        )


import pytest
from fastapi.testclient import TestClient

import app as app_module
from app import app
from security.dependencies import get_current_user


def make_user(
    role: str = "DRIVER",
    driver_id: str | None = "DRV001",
):
    return {
        "user_id": "TEST-USER-001",
        "cognito_sub": "TEST-COGNITO-001",
        "email": "driver@example.invalid",
        "full_name": "Test Driver",
        "app_role": role,
        "driver_id": driver_id,
        "user_status": "ACTIVE",
        "facility_access": [],
    }


@pytest.fixture
def user_context():
    return {
        "current_user": make_user()
    }


@pytest.fixture
def client(user_context):

    original_overrides = app.dependency_overrides.copy()

    app.dependency_overrides[get_current_user] = (
        lambda: user_context["current_user"]
    )

    try:
        with TestClient(app) as test_client:
            yield test_client

    finally:
        app.dependency_overrides.clear()
        app.dependency_overrides.update(original_overrides)


def test_driver_chat_requires_authentication(client):

    app.dependency_overrides.pop(get_current_user, None)

    response = client.get("/driver/chat/shipments")

    assert response.status_code == 401


def test_non_driver_cannot_access_driver_chat(
    client,
    user_context,
):

    user_context["current_user"] = make_user(
        role="COORDINATOR",
        driver_id=None,
    )

    response = client.get("/driver/chat/shipments")

    assert response.status_code == 403


def test_driver_sees_only_own_eligible_shipments(
    client,
    monkeypatch,
):

    captured = {}

    def fake_get_shipments(driver_id):
        captured["driver_id"] = driver_id

        return [
            {
                "shipment_id": "SHP1017",
                "current_status": "IN_TRANSIT",
            }
        ]

    monkeypatch.setattr(
        app_module,
        "get_active_shipments_for_driver",
        fake_get_shipments,
    )

    response = client.get("/driver/chat/shipments")

    assert response.status_code == 200
    assert captured["driver_id"] == "DRV001"

    data = response.json()

    assert data["success"] is True
    assert data["count"] == 1
    assert data["data"][0]["shipment_id"] == "SHP1017"


def test_open_conversation_uses_authenticated_driver_identity(
    client,
    monkeypatch,
):

    captured = {}

    def fake_open_conversation(driver_id, shipment_id):
        captured["driver_id"] = driver_id
        captured["shipment_id"] = shipment_id

        return {
            "created": True,
            "conversation": {
                "thread_id": "THR-TEST001",
                "driver_id": driver_id,
                "shipment_id": shipment_id,
                "thread_status": "OPEN",
            },
        }

    monkeypatch.setattr(
        app_module,
        "get_or_create_shipment_conversation",
        fake_open_conversation,
    )

    response = client.post(
        "/driver/chat/shipments/SHP1017/conversation"
    )

    assert response.status_code == 200
    assert captured["driver_id"] == "DRV001"
    assert captured["shipment_id"] == "SHP1017"

    assert response.json()["conversation"]["thread_id"] == "THR-TEST001"


def test_driver_cannot_open_another_drivers_conversation(
    client,
    monkeypatch,
):

    def reject_access(driver_id, shipment_id):
        raise ValueError(
            "Shipment is not assigned to the specified driver."
        )

    monkeypatch.setattr(
        app_module,
        "get_or_create_shipment_conversation",
        reject_access,
    )

    response = client.post(
        "/driver/chat/shipments/SHP1006/conversation"
    )

    assert response.status_code == 403


def test_driver_can_retrieve_conversation_messages(
    client,
    monkeypatch,
):

    def fake_get_messages(driver_id, thread_id):
        assert driver_id == "DRV001"
        assert thread_id == "THR-TEST001"

        return [
            {
                "chat_message_id": "MSG001",
                "thread_id": thread_id,
                "sender_type": "DRIVER",
                "message_text": "Truck delayed by traffic.",
            }
        ]

    monkeypatch.setattr(
        app_module,
        "get_messages_for_conversation",
        fake_get_messages,
    )

    response = client.get(
        "/driver/chat/conversations/THR-TEST001/messages"
    )

    assert response.status_code == 200
    assert response.json()["count"] == 1
    assert response.json()["data"][0]["sender_type"] == "DRIVER"


def test_completed_shipment_blocks_conversation_history(
    client,
    monkeypatch,
):

    def reject_ineligible_shipment(driver_id, thread_id):
        raise ValueError(
            "Shipment is no longer eligible for Driver Chat."
        )

    monkeypatch.setattr(
        app_module,
        "get_messages_for_conversation",
        reject_ineligible_shipment,
    )

    response = client.get(
        "/driver/chat/conversations/THR-TEST001/messages"
    )

    assert response.status_code == 409

def test_driver_can_send_chat_message(client, monkeypatch):
    captured = {}

    def fake_save_message(driver_id, thread_id, message_text, external_message_id=None):
        captured.update({
            "driver_id": driver_id,
            "thread_id": thread_id,
            "message_text": message_text,
            "external_message_id": external_message_id,
        })
        return {
            "created": True,
            "duplicate": False,
            "message": {
                "chat_message_id": "MSG-TEST001",
                "thread_id": thread_id,
                "sender_type": "DRIVER",
                "message_text": message_text,
            },
        }

    def fake_get_history(driver_id, thread_id):
        return [{
            "sender_type": "DRIVER",
            "message_text": "Truck delayed due to traffic.",
        }]

    def fake_run_agent(driver_id, thread_id, history):
        captured["agent_called"] = True
        return "Your traffic delay has been recorded."

    def fake_save_agent_message(driver_id, thread_id, message_text):
        return {
            "created": True,
            "message": {
                "chat_message_id": "MSG-AGENT001",
                "thread_id": thread_id,
                "sender_type": "AGENT",
                "message_text": message_text,
            },
        }

    monkeypatch.setattr(app_module, "save_chat_message", fake_save_message)
    monkeypatch.setattr(app_module, "get_messages_for_conversation", fake_get_history)
    monkeypatch.setattr(app_module, "run_driver_exception_agent", fake_run_agent)
    monkeypatch.setattr(app_module, "save_agent_chat_message", fake_save_agent_message)

    response = client.post(
        "/driver/chat/conversations/THR-TEST001/messages",
        json={
            "message_text": "Truck delayed due to traffic.",
            "external_message_id": "CLIENT-MSG-001",
        },
    )

    assert response.status_code == 200
    assert captured["driver_id"] == "DRV001"
    assert captured["thread_id"] == "THR-TEST001"
    assert captured["message_text"] == "Truck delayed due to traffic."
    assert captured["external_message_id"] == "CLIENT-MSG-001"
    assert captured["agent_called"] is True

    data = response.json()
    assert data["success"] is True
    assert data["duplicate"] is False
    assert data["agent_status"] == "completed"
    assert data["driver_message"]["sender_type"] == "DRIVER"
    assert data["agent_message"]["sender_type"] == "AGENT"



def test_driver_message_does_not_accept_client_driver_identity(
    client,
    monkeypatch,
):
    captured = {}

    def fake_save_message(
        driver_id,
        thread_id,
        message_text,
        external_message_id=None,
    ):
        captured["driver_id"] = driver_id

        return {
            "created": True,
            "duplicate": False,
            "message": {
                "chat_message_id": "MSG-TEST002",
                "thread_id": thread_id,
                "sender_type": "DRIVER",
                "message_text": message_text,
            },
        }

    monkeypatch.setattr(
        app_module,
        "save_chat_message",
        fake_save_message,
    )

    response = client.post(
        "/driver/chat/conversations/THR-TEST001/messages",
        json={
            "message_text": "Truck breakdown.",
            "driver_id": "DRV999",
        },
    )

    assert response.status_code == 422
    assert captured == {}


def test_duplicate_driver_message_returns_existing_message(client, monkeypatch):
    def fake_save_message(driver_id, thread_id, message_text, external_message_id=None):
        return {
            "created": False,
            "duplicate": True,
            "message": {
                "chat_message_id": "MSG-EXISTING",
                "thread_id": thread_id,
                "sender_type": "DRIVER",
                "message_text": message_text,
            },
        }

    def fake_get_history(driver_id, thread_id):
        return [
            {
                "sender_type": "DRIVER",
                "message_text": "Truck breakdown.",
            },
            {
                "sender_type": "AGENT",
                "message_text": "Your breakdown report has been recorded.",
            },
        ]

    def agent_must_not_run(*args, **kwargs):
        raise AssertionError("Agent must not run again for a duplicate message.")

    monkeypatch.setattr(app_module, "save_chat_message", fake_save_message)
    monkeypatch.setattr(app_module, "get_messages_for_conversation", fake_get_history)
    monkeypatch.setattr(app_module, "run_driver_exception_agent", agent_must_not_run)

    response = client.post(
        "/driver/chat/conversations/THR-TEST001/messages",
        json={
            "message_text": "Truck breakdown.",
            "external_message_id": "CLIENT-MSG-001",
        },
    )

    assert response.status_code == 200
    data = response.json()
    assert data["success"] is True
    assert data["duplicate"] is True
    assert data["agent_status"] == "already_processed"
    assert data["driver_message"]["chat_message_id"] == "MSG-EXISTING"
    assert data["agent_message"]["sender_type"] == "AGENT"



def test_driver_cannot_send_message_to_another_drivers_conversation(
    client,
    monkeypatch,
):
    def reject_access(
        driver_id,
        thread_id,
        message_text,
        external_message_id=None,
    ):
        raise ValueError(
            "Conversation access is denied."
        )

    monkeypatch.setattr(
        app_module,
        "save_chat_message",
        reject_access,
    )

    response = client.post(
        "/driver/chat/conversations/THR-OTHER/messages",
        json={
            "message_text": "Hello.",
        },
    )

    assert response.status_code == 403


def test_ineligible_shipment_blocks_driver_message(
    client,
    monkeypatch,
):
    def reject_ineligible(
        driver_id,
        thread_id,
        message_text,
        external_message_id=None,
    ):
        raise ValueError(
            "Shipment is no longer eligible for Driver Chat."
        )

    monkeypatch.setattr(
        app_module,
        "save_chat_message",
        reject_ineligible,
    )

    response = client.post(
        "/driver/chat/conversations/THR-TEST001/messages",
        json={
            "message_text": "Hello.",
        },
    )

    assert response.status_code == 409


def test_non_driver_cannot_send_driver_chat_message(
    client,
    user_context,
):
    user_context["current_user"] = make_user(
        role="COORDINATOR",
        driver_id=None,
    )

    response = client.post(
        "/driver/chat/conversations/THR-TEST001/messages",
        json={
            "message_text": "Hello.",
        },
    )

    assert response.status_code == 403
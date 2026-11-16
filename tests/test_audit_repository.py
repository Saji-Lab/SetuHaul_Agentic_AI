
import pytest

from repositories.audit_repository import (
    record_audit_event,
    get_audit_events_by_shipment,
)


def test_audit_event_lifecycle():

    created = record_audit_event(
        shipment_id="SHP1017",
        event_type="APPROVAL_GRANTED",
        performed_by="TEST_MANAGER",
        actor_role="OPERATIONS_MANAGER",
        previous_value={
            "approval_status": "PENDING"
        },
        new_value={
            "approval_status": "APPROVED"
        },
        event_details={
            "comments": "Approved for testing."
        },
        correlation_id="TEST-CORRELATION-001",
    )

    assert created["audit_event_id"]
    assert created["shipment_id"] == "SHP1017"
    assert created["event_type"] == "APPROVAL_GRANTED"

    events = get_audit_events_by_shipment("SHP1017")

    matching_event = next(
        (
            event for event in events
            if event["audit_event_id"] == created["audit_event_id"]
        ),
        None,
    )

    assert matching_event is not None
    assert matching_event["performed_by"] == "TEST_MANAGER"
    assert matching_event["actor_role"] == "OPERATIONS_MANAGER"
    assert matching_event["previous_value"]["approval_status"] == "PENDING"
    assert matching_event["new_value"]["approval_status"] == "APPROVED"
    assert matching_event["event_details"]["comments"] == "Approved for testing."


def test_empty_shipment_id_rejected():

    with pytest.raises(ValueError):
        record_audit_event(
            shipment_id="",
            event_type="TEST_EVENT",
            performed_by="TEST_USER",
        )


def test_empty_event_type_rejected():

    with pytest.raises(ValueError):
        record_audit_event(
            shipment_id="SHP1017",
            event_type="",
            performed_by="TEST_USER",
        )


def test_empty_performed_by_rejected():

    with pytest.raises(ValueError):
        record_audit_event(
            shipment_id="SHP1017",
            event_type="TEST_EVENT",
            performed_by="",
        )

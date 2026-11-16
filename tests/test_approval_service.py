
import pytest

from services.approval_service import (
    fetch_pending_approvals,
    fetch_approval_details,
    review_approval_request,
)

from repositories.approval_repository import (
    create_approval_request,
)


def _create_test_request():

    return create_approval_request(
        shipment_id="SHP1017",
        requested_action="CREATE_APPOINTMENT",
        proposed_slot_id=None,
        request_reason="Low ETA confidence requires review.",
        risk_level="MEDIUM",
        request_context={
            "eta_confidence": "LOW",
            "policy_decision": "APPROVAL_REQUIRED",
        },
        requested_by="TEST_COORDINATOR",
    )


def test_fetch_pending_approvals():

    created = _create_test_request()

    result = fetch_pending_approvals()

    assert result["success"] is True
    assert isinstance(result["data"], list)

    assert any(
        item["approval_request_id"] == created["approval_request_id"]
        for item in result["data"]
    )


def test_fetch_approval_details():

    created = _create_test_request()

    result = fetch_approval_details(
        created["approval_request_id"]
    )

    assert result["success"] is True
    assert result["data"] is not None
    assert result["data"]["shipment_id"] == "SHP1017"


def test_approve_request_and_create_audit_event():

    created = _create_test_request()
    request_id = created["approval_request_id"]

    result = review_approval_request(
        approval_request_id=request_id,
        decision="APPROVED",
        reviewed_by="TEST_MANAGER",
        review_comments="Approved for testing.",
    )

    assert result["success"] is True
    assert result["data"]["approval"]["approval_status"] == "APPROVED"
    assert result["data"]["audit_event"]["event_type"] == "APPROVAL_GRANTED"
    assert result["data"]["booking_created"] is False


def test_reject_request_and_create_audit_event():

    created = _create_test_request()
    request_id = created["approval_request_id"]

    result = review_approval_request(
        approval_request_id=request_id,
        decision="REJECTED",
        reviewed_by="TEST_MANAGER",
        review_comments="Insufficient operational justification.",
    )

    assert result["success"] is True
    assert result["data"]["approval"]["approval_status"] == "REJECTED"
    assert result["data"]["audit_event"]["event_type"] == "APPROVAL_REJECTED"


def test_already_reviewed_request_cannot_be_reviewed_again():

    created = _create_test_request()
    request_id = created["approval_request_id"]

    first_result = review_approval_request(
        approval_request_id=request_id,
        decision="APPROVED",
        reviewed_by="TEST_MANAGER",
    )

    assert first_result["success"] is True

    second_result = review_approval_request(
        approval_request_id=request_id,
        decision="REJECTED",
        reviewed_by="ANOTHER_MANAGER",
    )

    assert second_result["success"] is False
    assert second_result["data"] is None


def test_invalid_decision_rejected():

    created = _create_test_request()

    result = review_approval_request(
        approval_request_id=created["approval_request_id"],
        decision="MAYBE",
        reviewed_by="TEST_MANAGER",
    )

    assert result["success"] is False


def test_missing_approval_request():

    result = fetch_approval_details("NON_EXISTENT_REQUEST")

    assert result["success"] is False
    assert result["data"] is None

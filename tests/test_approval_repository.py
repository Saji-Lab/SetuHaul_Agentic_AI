
import pytest

from repositories.approval_repository import (
    create_approval_request,
    get_approval_request,
    get_pending_approval_requests,
    update_approval_status,
)


def test_approval_request_lifecycle():

    # 1. Create an approval request.
    created = create_approval_request(
        shipment_id="SHP1017",
        requested_action="CREATE_APPOINTMENT",
        proposed_slot_id=None,
        request_reason="Low ETA confidence requires review.",
        risk_level="MEDIUM",
        request_context={
            "eta_confidence": "LOW",
            "policy_decision": "APPROVAL_REQUIRED",
            "booking_created": False,
        },
        requested_by="TEST_COORDINATOR",
    )

    request_id = created["approval_request_id"]

    assert created["approval_status"] == "PENDING"

    # 2. Retrieve the approval request.
    retrieved = get_approval_request(request_id)

    assert retrieved is not None, (
        "Approval request was not found after creation."
    )

    assert retrieved["shipment_id"] == "SHP1017"
    assert retrieved["approval_status"] == "PENDING"
    assert retrieved["request_context"]["eta_confidence"] == "LOW"

    # 3. Verify that it appears in the pending queue.
    pending = get_pending_approval_requests()

    assert any(
        item["approval_request_id"] == request_id
        for item in pending
    )

    # 4. Approve the request.
    updated = update_approval_status(
        approval_request_id=request_id,
        decision="APPROVED",
        reviewed_by="TEST_MANAGER",
        review_comments="Approved for testing.",
    )

    assert updated["approval_status"] == "APPROVED"

    # 5. Retrieve the updated request.
    final_record = get_approval_request(request_id)

    assert final_record is not None, (
        "Approval request was not found after update."
    )

    assert final_record["approval_status"] == "APPROVED"
    assert final_record["reviewed_by"] == "TEST_MANAGER"
    assert final_record["review_comments"] == "Approved for testing."

    # 6. Verify that it no longer appears in the pending queue.
    pending_after_approval = get_pending_approval_requests()

    assert not any(
        item["approval_request_id"] == request_id
        for item in pending_after_approval
    )


def test_empty_shipment_id_rejected():

    with pytest.raises(ValueError):
        create_approval_request(
            shipment_id="",
            requested_action="CREATE_APPOINTMENT",
            proposed_slot_id=None,
            request_reason="Test",
            risk_level="LOW",
            request_context={},
            requested_by="TEST_USER",
        )


def test_invalid_decision_rejected():

    with pytest.raises(ValueError):
        update_approval_status(
            approval_request_id="TEST-ID",
            decision="MAYBE",
            reviewed_by="TEST_MANAGER",
        )

if __name__ == "__main__":
    pytest.main(["-v", __file__])
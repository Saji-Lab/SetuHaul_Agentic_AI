import pytest
from fastapi.testclient import TestClient

import app as app_module
from app import app
from security import dependencies as security
from security.dependencies import get_current_user


# =========================================================
# Test helpers
# =========================================================

def make_user(
    role="ADMIN",
    facility_access=None,
):
    return {
        "user_id": "TEST-USER-001",
        "cognito_sub": "TEST-COGNITO-001",
        "email": "test@example.invalid",
        "full_name": "Test User",
        "app_role": role,
        "driver_id": None,
        "user_status": "ACTIVE",
        "facility_access": facility_access or [],
    }


def make_shipment(
    shipment_id="SHP001",
    facility_id="F001",
):
    return {
        "shipment_id": shipment_id,
        "driver_id": "DRIVER001",
        "destination_facility_id": facility_id,
    }


def coordinator_access(
    facility_id="F001",
    can_view=True,
    can_manage=True,
):
    return [
        {
            "facility_id": facility_id,
            "can_view": int(can_view),
            "can_manage": int(can_manage),
        }
    ]


# =========================================================
# Fixtures
# =========================================================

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


@pytest.fixture
def approval_data(monkeypatch):

    approvals = {
        "APR001": {
            "approval_request_id": "APR001",
            "shipment_id": "SHP001",
            "requested_action": "CREATE_APPOINTMENT",
            "approval_status": "PENDING",
        },
        "APR002": {
            "approval_request_id": "APR002",
            "shipment_id": "SHP002",
            "requested_action": "CREATE_APPOINTMENT",
            "approval_status": "PENDING",
        },
    }

    shipments = {
        "SHP001": make_shipment(
            "SHP001",
            "F001",
        ),
        "SHP002": make_shipment(
            "SHP002",
            "F002",
        ),
    }

    # Mock repository access used by authorization dependencies.
    monkeypatch.setattr(
        security,
        "get_approval_request",
        lambda approval_id: approvals.get(approval_id),
    )

    monkeypatch.setattr(
        security,
        "get_shipment_by_id",
        lambda shipment_id: shipments.get(shipment_id),
    )

    return approvals, shipments


# =========================================================
# TEST 1: Unauthenticated users cannot access approvals
# =========================================================

def test_approval_list_requires_authentication(client):

    app.dependency_overrides.pop(
        get_current_user,
        None,
    )

    response = client.get("/approvals")

    assert response.status_code == 401


# =========================================================
# TEST 2: Drivers cannot access approval workflows
# =========================================================

def test_driver_cannot_access_approvals(
    client,
    user_context,
):

    user_context["current_user"] = make_user(
        role="DRIVER"
    )

    response = client.get("/approvals")

    assert response.status_code == 403


# =========================================================
# TEST 3: Admin can see all pending approvals
# =========================================================

def test_admin_can_view_all_pending_approvals(
    client,
    monkeypatch,
):

    pending_records = [
        {
            "approval_request_id": "APR001",
            "shipment_id": "SHP001",
        },
        {
            "approval_request_id": "APR002",
            "shipment_id": "SHP002",
        },
    ]

    monkeypatch.setattr(
        app_module,
        "fetch_pending_approvals",
        lambda: {
            "success": True,
            "message": "Retrieved.",
            "data": pending_records,
        },
    )

    response = client.get("/approvals")

    assert response.status_code == 200

    ids = [
        item["approval_request_id"]
        for item in response.json()["data"]
    ]

    assert ids == ["APR001", "APR002"]


# =========================================================
# TEST 4: Coordinator sees only assigned facilities
# =========================================================

def test_coordinator_sees_only_assigned_facility_approvals(
    client,
    user_context,
    approval_data,
    monkeypatch,
):

    user_context["current_user"] = make_user(
        role="COORDINATOR",
        facility_access=coordinator_access(
            facility_id="F001",
            can_view=True,
            can_manage=False,
        ),
    )

    pending_records = [
        {
            "approval_request_id": "APR001",
            "shipment_id": "SHP001",
        },
        {
            "approval_request_id": "APR002",
            "shipment_id": "SHP002",
        },
    ]

    monkeypatch.setattr(
        app_module,
        "fetch_pending_approvals",
        lambda: {
            "success": True,
            "message": "Retrieved.",
            "data": pending_records,
        },
    )

    response = client.get("/approvals")

    assert response.status_code == 200

    ids = [
        item["approval_request_id"]
        for item in response.json()["data"]
    ]

    assert ids == ["APR001"]


# =========================================================
# TEST 5: Coordinator cannot view unassigned approval
# =========================================================

def test_coordinator_cannot_view_unassigned_approval(
    client,
    user_context,
    approval_data,
    monkeypatch,
):

    approvals, _ = approval_data

    user_context["current_user"] = make_user(
        role="COORDINATOR",
        facility_access=coordinator_access("F001"),
    )

    monkeypatch.setattr(
        app_module,
        "fetch_approval_details",
        lambda approval_id: {
            "success": True,
            "message": "Retrieved.",
            "data": approvals[approval_id],
        },
    )

    response = client.get("/approvals/APR002")

    assert response.status_code == 403


# =========================================================
# TEST 6: View-only coordinator cannot review approvals
# =========================================================

def test_view_only_coordinator_cannot_review_approval(
    client,
    user_context,
    approval_data,
):

    user_context["current_user"] = make_user(
        role="COORDINATOR",
        facility_access=coordinator_access(
            facility_id="F001",
            can_view=True,
            can_manage=False,
        ),
    )

    response = client.post(
        "/approvals/APR001/review",
        json={
            "decision": "APPROVED",
            "review_comments": "Test approval",
        },
    )

    assert response.status_code == 403


# =========================================================
# TEST 7: Reviewer identity comes from authenticated user
# =========================================================

def test_approval_review_uses_authenticated_identity(
    client,
    user_context,
    approval_data,
    monkeypatch,
):

    user_context["current_user"] = make_user(
        role="COORDINATOR",
        facility_access=coordinator_access(
            facility_id="F001",
            can_view=True,
            can_manage=True,
        ),
    )

    captured = {}

    def fake_review(**kwargs):
        captured.update(kwargs)

        return {
            "success": True,
            "message": "Approval reviewed.",
            "data": {},
        }

    monkeypatch.setattr(
        app_module,
        "review_approval_request",
        fake_review,
    )

    response = client.post(
        "/approvals/APR001/review",
        json={
            "decision": "APPROVED",
            "review_comments": "Approved for testing.",
        },
    )

    assert response.status_code == 200

    assert captured["reviewed_by"] == "TEST-USER-001"

    assert captured["actor_role"] == "OPERATIONS_MANAGER"

    assert captured["decision"] == "APPROVED"


# =========================================================
# TEST 8: Caller cannot supply reviewer identity or role
# =========================================================

def test_review_rejects_caller_supplied_identity(
    client,
     approval_data,
):

    response = client.post(
        "/approvals/APR001/review",
        json={
            "decision": "APPROVED",
            "reviewed_by": "ATTACKER",
            "actor_role": "ADMIN",
        },
    )

    assert response.status_code == 422


# =========================================================
# TEST 9: Execution uses authenticated user identity
# =========================================================

def test_execution_uses_authenticated_identity(
    client,
    user_context,
    approval_data,
    monkeypatch,
):

    approvals, _ = approval_data

    user_context["current_user"] = make_user(
        role="COORDINATOR",
        facility_access=coordinator_access(
            facility_id="F001",
            can_view=True,
            can_manage=True,
        ),
    )

    approved_record = {
        **approvals["APR001"],
        "approval_status": "APPROVED",
    }

    monkeypatch.setattr(
        app_module,
        "fetch_approval_details",
        lambda approval_id: {
            "success": True,
            "message": "Retrieved.",
            "data": approved_record,
        },
    )

    captured = {}

    def fake_execution(**kwargs):
        captured.update(kwargs)

        return {
            "success": True,
            "message": "Booking executed.",
            "data": {},
        }

    monkeypatch.setattr(
        app_module,
        "execute_approved_booking",
        fake_execution,
    )

    # A caller-supplied identity must not control execution.
    response = client.post(
        "/approvals/APR001/execute",
        json={
            "performed_by": "ATTACKER",
        },
    )

    assert response.status_code == 200

    assert captured["performed_by"] == "TEST-USER-001"


# =========================================================
# TEST 10: Pending approvals cannot be executed
# =========================================================

def test_pending_approval_cannot_be_executed(
    client,
    user_context,
    approval_data,
    monkeypatch,
):

    approvals, _ = approval_data

    user_context["current_user"] = make_user(
        role="COORDINATOR",
        facility_access=coordinator_access(
            facility_id="F001",
            can_view=True,
            can_manage=True,
        ),
    )

    monkeypatch.setattr(
        app_module,
        "fetch_approval_details",
        lambda approval_id: {
            "success": True,
            "message": "Retrieved.",
            "data": approvals["APR001"],
        },
    )

    response = client.post(
        "/approvals/APR001/execute"
    )

    assert response.status_code == 409
import pytest
from fastapi import HTTPException

from security import dependencies as security


def make_user(role="COORDINATOR", driver_id=None, facility_access=None):
    return {
        "user_id": "USER001",
        "cognito_sub": "COGNITO001",
        "app_role": role,
        "driver_id": driver_id,
        "user_status": "ACTIVE",
        "facility_access": facility_access or [],
    }


def make_shipment(
    driver_id="DRIVER001",
    facility_id="F001",
):
    return {
        "shipment_id": "SHP001",
        "driver_id": driver_id,
        "destination_facility_id": facility_id,
    }


def coordinator_with_access(
    facility_id="F001",
    can_view=True,
    can_manage=True,
):
    return make_user(
        role="COORDINATOR",
        facility_access=[
            {
                "facility_id": facility_id,
                "can_view": int(can_view),
                "can_manage": int(can_manage),
            }
        ],
    )


# ---------------------------------------------------------
# Shipment authorization
# ---------------------------------------------------------

def test_driver_can_access_own_shipment(monkeypatch):
    monkeypatch.setattr(
        security,
        "get_shipment_by_id",
        lambda shipment_id: make_shipment(),
    )

    user = make_user(
        role="DRIVER",
        driver_id="DRIVER001",
    )

    shipment = security.authorize_shipment_access(
        "SHP001",
        user,
        "view",
    )

    assert shipment["shipment_id"] == "SHP001"


def test_driver_cannot_access_another_drivers_shipment(monkeypatch):
    monkeypatch.setattr(
        security,
        "get_shipment_by_id",
        lambda shipment_id: make_shipment(
            driver_id="DRIVER002"
        ),
    )

    user = make_user(
        role="DRIVER",
        driver_id="DRIVER001",
    )

    with pytest.raises(HTTPException) as error:
        security.authorize_shipment_access(
            "SHP001",
            user,
            "view",
        )

    assert error.value.status_code == 403


def test_driver_cannot_manage_shipment(monkeypatch):
    monkeypatch.setattr(
        security,
        "get_shipment_by_id",
        lambda shipment_id: make_shipment(),
    )

    user = make_user(
        role="DRIVER",
        driver_id="DRIVER001",
    )

    with pytest.raises(HTTPException) as error:
        security.authorize_shipment_access(
            "SHP001",
            user,
            "manage",
        )

    assert error.value.status_code == 403


def test_coordinator_can_view_assigned_shipment(monkeypatch):
    monkeypatch.setattr(
        security,
        "get_shipment_by_id",
        lambda shipment_id: make_shipment(),
    )

    user = coordinator_with_access(can_view=True)

    shipment = security.authorize_shipment_access(
        "SHP001",
        user,
        "view",
    )

    assert shipment["shipment_id"] == "SHP001"


def test_coordinator_can_manage_assigned_shipment(monkeypatch):
    monkeypatch.setattr(
        security,
        "get_shipment_by_id",
        lambda shipment_id: make_shipment(),
    )

    user = coordinator_with_access(
        can_view=True,
        can_manage=True,
    )

    shipment = security.authorize_shipment_access(
        "SHP001",
        user,
        "manage",
    )

    assert shipment["shipment_id"] == "SHP001"


def test_coordinator_cannot_manage_view_only_shipment(monkeypatch):
    monkeypatch.setattr(
        security,
        "get_shipment_by_id",
        lambda shipment_id: make_shipment(),
    )

    user = coordinator_with_access(
        can_view=True,
        can_manage=False,
    )

    with pytest.raises(HTTPException) as error:
        security.authorize_shipment_access(
            "SHP001",
            user,
            "manage",
        )

    assert error.value.status_code == 403


def test_coordinator_cannot_access_unassigned_facility(monkeypatch):
    monkeypatch.setattr(
        security,
        "get_shipment_by_id",
        lambda shipment_id: make_shipment(
            facility_id="F002"
        ),
    )

    user = coordinator_with_access(facility_id="F001")

    with pytest.raises(HTTPException) as error:
        security.authorize_shipment_access(
            "SHP001",
            user,
            "view",
        )

    assert error.value.status_code == 403


def test_admin_can_access_any_shipment(monkeypatch):
    monkeypatch.setattr(
        security,
        "get_shipment_by_id",
        lambda shipment_id: make_shipment(
            facility_id="F999"
        ),
    )

    user = make_user(role="ADMIN")

    shipment = security.authorize_shipment_access(
        "SHP001",
        user,
        "manage",
    )

    assert shipment["shipment_id"] == "SHP001"


def test_unknown_shipment_returns_404(monkeypatch):
    monkeypatch.setattr(
        security,
        "get_shipment_by_id",
        lambda shipment_id: None,
    )

    user = make_user(role="ADMIN")

    with pytest.raises(HTTPException) as error:
        security.authorize_shipment_access(
            "UNKNOWN",
            user,
        )

    assert error.value.status_code == 404


def test_shipment_repository_failure_returns_503(monkeypatch):
    def fail_repository(shipment_id):
        raise RuntimeError("Database unavailable")

    monkeypatch.setattr(
        security,
        "get_shipment_by_id",
        fail_repository,
    )

    user = make_user(role="ADMIN")

    with pytest.raises(HTTPException) as error:
        security.authorize_shipment_access(
            "SHP001",
            user,
        )

    assert error.value.status_code == 503


# ---------------------------------------------------------
# Exception authorization
# ---------------------------------------------------------

def test_driver_can_access_own_exception(monkeypatch):
    monkeypatch.setattr(
        security,
        "get_exception_by_id",
        lambda exception_id: {
            "exception_id": exception_id,
            "shipment_id": "SHP001",
            "driver_id": "DRIVER001",
        },
    )

    monkeypatch.setattr(
        security,
        "get_shipment_by_id",
        lambda shipment_id: make_shipment(),
    )

    user = make_user(
        role="DRIVER",
        driver_id="DRIVER001",
    )

    dependency = security.require_exception_access()

    result = dependency(
        exception_id="EXC001",
        current_user=user,
    )

    assert result["driver_id"] == "DRIVER001"


def test_driver_cannot_access_another_drivers_exception(monkeypatch):
    monkeypatch.setattr(
        security,
        "get_exception_by_id",
        lambda exception_id: {
            "exception_id": exception_id,
            "shipment_id": "SHP001",
            "driver_id": "DRIVER002",
        },
    )

    monkeypatch.setattr(
        security,
        "get_shipment_by_id",
        lambda shipment_id: make_shipment(),
    )

    user = make_user(
        role="DRIVER",
        driver_id="DRIVER001",
    )

    dependency = security.require_exception_access()

    with pytest.raises(HTTPException) as error:
        dependency(
            exception_id="EXC001",
            current_user=user,
        )

    assert error.value.status_code == 403


def test_unknown_exception_returns_404(monkeypatch):
    monkeypatch.setattr(
        security,
        "get_exception_by_id",
        lambda exception_id: None,
    )

    user = make_user(role="ADMIN")

    dependency = security.require_exception_access()

    with pytest.raises(HTTPException) as error:
        dependency(
            exception_id="UNKNOWN",
            current_user=user,
        )

    assert error.value.status_code == 404


# ---------------------------------------------------------
# Approval authorization
# ---------------------------------------------------------

def test_driver_cannot_access_approval(monkeypatch):
    user = make_user(
        role="DRIVER",
        driver_id="DRIVER001",
    )

    dependency = security.require_approval_access()

    with pytest.raises(HTTPException) as error:
        dependency(
            approval_request_id="APR001",
            current_user=user,
        )

    assert error.value.status_code == 403


def test_coordinator_can_manage_assigned_approval(monkeypatch):
    monkeypatch.setattr(
        security,
        "get_approval_request",
        lambda approval_request_id: {
            "approval_request_id": approval_request_id,
            "shipment_id": "SHP001",
        },
    )

    monkeypatch.setattr(
        security,
        "get_shipment_by_id",
        lambda shipment_id: make_shipment(),
    )

    user = coordinator_with_access(
        can_view=True,
        can_manage=True,
    )

    dependency = security.require_approval_access("manage")

    result = dependency(
        approval_request_id="APR001",
        current_user=user,
    )

    assert result["app_role"] == "COORDINATOR"


def test_coordinator_cannot_manage_unassigned_approval(monkeypatch):
    monkeypatch.setattr(
        security,
        "get_approval_request",
        lambda approval_request_id: {
            "approval_request_id": approval_request_id,
            "shipment_id": "SHP001",
        },
    )

    monkeypatch.setattr(
        security,
        "get_shipment_by_id",
        lambda shipment_id: make_shipment(
            facility_id="F002"
        ),
    )

    user = coordinator_with_access(facility_id="F001")

    dependency = security.require_approval_access("manage")

    with pytest.raises(HTTPException) as error:
        dependency(
            approval_request_id="APR001",
            current_user=user,
        )

    assert error.value.status_code == 403


def test_admin_can_manage_any_approval(monkeypatch):
    monkeypatch.setattr(
        security,
        "get_approval_request",
        lambda approval_request_id: {
            "approval_request_id": approval_request_id,
            "shipment_id": "SHP001",
        },
    )

    monkeypatch.setattr(
        security,
        "get_shipment_by_id",
        lambda shipment_id: make_shipment(
            facility_id="F999"
        ),
    )

    user = make_user(role="ADMIN")

    dependency = security.require_approval_access("manage")

    result = dependency(
        approval_request_id="APR001",
        current_user=user,
    )

    assert result["app_role"] == "ADMIN"
def test_coordinator_can_view_assigned_facility_directly():
    user = coordinator_with_access(
        facility_id="F001",
        can_view=True,
        can_manage=False,
    )

    result = security.authorize_facility_access(
        facility_id="F001",
        current_user=user,
        permission="view",
    )

    assert result["user_id"] == "USER001"


def test_coordinator_cannot_view_unassigned_facility_directly():
    user = coordinator_with_access(facility_id="F001")

    with pytest.raises(HTTPException) as error:
        security.authorize_facility_access(
            facility_id="F002",
            current_user=user,
            permission="view",
        )

    assert error.value.status_code == 403


def test_coordinator_can_manage_assigned_facility():
    user = coordinator_with_access(
        facility_id="F001",
        can_view=True,
        can_manage=True,
    )

    result = security.authorize_facility_access(
        facility_id="F001",
        current_user=user,
        permission="manage",
    )

    assert result["user_id"] == "USER001"


def test_admin_can_manage_any_facility_directly():
    user = make_user(role="ADMIN")

    result = security.authorize_facility_access(
        facility_id="F999",
        current_user=user,
        permission="manage",
    )

    assert result["app_role"] == "ADMIN"


def test_driver_cannot_access_facility_directly():
    user = make_user(role="DRIVER")

    with pytest.raises(HTTPException) as error:
        security.authorize_facility_access(
            facility_id="F001",
            current_user=user,
            permission="view",
        )

    assert error.value.status_code == 403

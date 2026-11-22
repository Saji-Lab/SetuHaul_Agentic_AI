import pytest
from typing import Literal, cast
from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials

from security import dependencies as security

from security.cognito import (
    CognitoConfigurationError,
    CognitoJwksUnavailable,
    InvalidCognitoToken,
)


@pytest.fixture
def credentials():
    return HTTPAuthorizationCredentials(
        scheme="Bearer",
        credentials="test-token",
    )


def make_user(
    role="COORDINATOR",
    status="ACTIVE",
    facility_access=None,
):
    return {
        "user_id": "USER001",
        "cognito_sub": "COGNITO001",
        "email": "test@example.invalid",
        "full_name": "Test User",
        "app_role": role,
        "driver_id": None,
        "user_status": status,
        "facility_access": facility_access or [],
    }


def mock_authenticated_user(monkeypatch, user):
    monkeypatch.setattr(
        security,
        "decode_cognito_access_token",
        lambda token: {"sub": "COGNITO001"},
    )

    monkeypatch.setattr(
        security,
        "get_app_user_by_cognito_sub",
        lambda cognito_sub: user,
    )


# ---------------------------------------------------------
# Authentication tests
# ---------------------------------------------------------

def test_missing_credentials_returns_401():
    with pytest.raises(HTTPException) as error:
        security.get_current_user(None)

    assert error.value.status_code == 401


def test_invalid_token_returns_401(monkeypatch, credentials):
    def reject_token(token):
        raise InvalidCognitoToken("Invalid token.")

    monkeypatch.setattr(
        security,
        "decode_cognito_access_token",
        reject_token,
    )

    with pytest.raises(HTTPException) as error:
        security.get_current_user(credentials)

    assert error.value.status_code == 401


def test_unregistered_user_returns_403(
    monkeypatch,
    credentials,
):
    mock_authenticated_user(monkeypatch, None)

    with pytest.raises(HTTPException) as error:
        security.get_current_user(credentials)

    assert error.value.status_code == 403


def test_suspended_user_returns_403(
    monkeypatch,
    credentials,
):
    mock_authenticated_user(
        monkeypatch,
        make_user(status="SUSPENDED"),
    )

    with pytest.raises(HTTPException) as error:
        security.get_current_user(credentials)

    assert error.value.status_code == 403


def test_inactive_user_returns_403(
    monkeypatch,
    credentials,
):
    mock_authenticated_user(
        monkeypatch,
        make_user(status="INACTIVE"),
    )

    with pytest.raises(HTTPException) as error:
        security.get_current_user(credentials)

    assert error.value.status_code == 403


def test_user_with_invalid_role_returns_403(
    monkeypatch,
    credentials,
):
    mock_authenticated_user(
        monkeypatch,
        make_user(role="SUPER_ADMIN"),
    )

    with pytest.raises(HTTPException) as error:
        security.get_current_user(credentials)

    assert error.value.status_code == 403


def test_active_coordinator_is_authenticated(
    monkeypatch,
    credentials,
):
    user = make_user()

    mock_authenticated_user(monkeypatch, user)

    result = security.get_current_user(credentials)

    assert result["user_id"] == "USER001"
    assert result["app_role"] == "COORDINATOR"
    assert result["user_status"] == "ACTIVE"


def test_cognito_configuration_error_returns_503(
    monkeypatch,
    credentials,
):
    def fail_configuration(token):
        raise CognitoConfigurationError("Missing configuration.")

    monkeypatch.setattr(
        security,
        "decode_cognito_access_token",
        fail_configuration,
    )

    with pytest.raises(HTTPException) as error:
        security.get_current_user(credentials)

    assert error.value.status_code == 503


def test_jwks_unavailable_returns_503(
    monkeypatch,
    credentials,
):
    def fail_jwks(token):
        raise CognitoJwksUnavailable("JWKS unavailable.")

    monkeypatch.setattr(
        security,
        "decode_cognito_access_token",
        fail_jwks,
    )

    with pytest.raises(HTTPException) as error:
        security.get_current_user(credentials)

    assert error.value.status_code == 503


def test_database_lookup_failure_returns_503(
    monkeypatch,
    credentials,
):
    monkeypatch.setattr(
        security,
        "decode_cognito_access_token",
        lambda token: {"sub": "COGNITO001"},
    )

    def fail_database(cognito_sub):
        raise RuntimeError("Database unavailable.")

    monkeypatch.setattr(
        security,
        "get_app_user_by_cognito_sub",
        fail_database,
    )

    with pytest.raises(HTTPException) as error:
        security.get_current_user(credentials)

    assert error.value.status_code == 503


# ---------------------------------------------------------
# Role-based authorization tests
# ---------------------------------------------------------

def test_coordinator_can_access_coordinator_endpoint():
    dependency = security.require_roles("COORDINATOR")

    user = make_user(role="COORDINATOR")

    result = dependency(current_user=user)

    assert result["app_role"] == "COORDINATOR"


def test_driver_cannot_access_coordinator_endpoint():
    dependency = security.require_roles("COORDINATOR")

    user = make_user(role="DRIVER")

    with pytest.raises(HTTPException) as error:
        dependency(current_user=user)

    assert error.value.status_code == 403


def test_admin_can_access_admin_endpoint():
    dependency = security.require_roles("ADMIN")

    user = make_user(role="ADMIN")

    result = dependency(current_user=user)

    assert result["app_role"] == "ADMIN"


def test_invalid_role_dependency_is_rejected():
    with pytest.raises(ValueError):
        security.require_roles("SUPER_ADMIN")


def test_empty_role_dependency_is_rejected():
    with pytest.raises(ValueError):
        security.require_roles()


# ---------------------------------------------------------
# Facility authorization tests
# ---------------------------------------------------------

def test_coordinator_can_view_assigned_facility():
    dependency = security.require_facility_access("view")

    user = make_user(
        facility_access=[
            {
                "facility_id": "F001",
                "can_view": 1,
                "can_manage": 1,
            }
        ]
    )

    result = dependency(
        facility_id="F001",
        current_user=user,
    )

    assert result["user_id"] == "USER001"


def test_coordinator_cannot_view_unassigned_facility():
    dependency = security.require_facility_access("view")

    user = make_user(
        facility_access=[
            {
                "facility_id": "F001",
                "can_view": 1,
                "can_manage": 1,
            }
        ]
    )

    with pytest.raises(HTTPException) as error:
        dependency(
            facility_id="F002",
            current_user=user,
        )

    assert error.value.status_code == 403


def test_coordinator_cannot_manage_view_only_facility():
    dependency = security.require_facility_access("manage")

    user = make_user(
        facility_access=[
            {
                "facility_id": "F001",
                "can_view": 1,
                "can_manage": 0,
            }
        ]
    )

    with pytest.raises(HTTPException) as error:
        dependency(
            facility_id="F001",
            current_user=user,
        )

    assert error.value.status_code == 403


def test_driver_cannot_access_operations_facility():
    dependency = security.require_facility_access("view")

    user = make_user(role="DRIVER")

    with pytest.raises(HTTPException) as error:
        dependency(
            facility_id="F001",
            current_user=user,
        )

    assert error.value.status_code == 403


def test_admin_can_access_any_facility():
    dependency = security.require_facility_access("manage")

    user = make_user(role="ADMIN")

    result = dependency(
        facility_id="F999",
        current_user=user,
    )

    assert result["app_role"] == "ADMIN"


def test_invalid_facility_permission_is_rejected():
    # Simulate an invalid value arriving at runtime.
    invalid_permission = cast(
        Literal["view", "manage"],
        "delete",
    )

    with pytest.raises(ValueError):
        security.require_facility_access(invalid_permission)
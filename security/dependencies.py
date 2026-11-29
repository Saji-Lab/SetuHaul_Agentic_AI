import logging
from typing import Any, Callable, Literal

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from repositories.user_repository import get_app_user_by_cognito_sub
from repositories.shipment_repository import get_shipment_by_id
from repositories.exception_repository import get_exception_by_id
from repositories.approval_repository import get_approval_request
from security.cognito import (
    CognitoConfigurationError,
    CognitoJwksUnavailable,
    InvalidCognitoToken,
    decode_cognito_access_token,
)

logger = logging.getLogger(__name__)

APP_ROLES = {
    "DRIVER",
    "COORDINATOR",
    "ADMIN",
}

bearer_scheme = HTTPBearer(auto_error=False)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(
        bearer_scheme
    ),
) -> dict[str, Any]:
    """
    Authenticate the request and resolve its SetuHaul identity.

    The Cognito subject is trusted only after JWT verification.
    The SetuHaul database determines application role and status.
    """

    # 1. Require a Bearer token.
    if credentials is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication credentials are required.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    # 2. Verify the Cognito access token.
    try:
        claims = decode_cognito_access_token(
            credentials.credentials
        )

    except InvalidCognitoToken as error:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired access token.",
            headers={"WWW-Authenticate": "Bearer"},
        ) from error

    except CognitoConfigurationError as error:
        logger.error("Cognito configuration error: %s", error)

        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication service is not configured.",
        ) from error

    except CognitoJwksUnavailable as error:
        logger.error("Cognito signing keys unavailable.")

        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication service is temporarily unavailable.",
        ) from error

    # 3. Resolve the trusted Cognito subject to a SetuHaul user.
    cognito_sub = claims["sub"]

    try:
        user = get_app_user_by_cognito_sub(cognito_sub)

    except Exception as error:
        logger.exception(
            "Unable to resolve authenticated SetuHaul user."
        )

        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Unable to verify application user status.",
        ) from error

    # 4. The person may be authenticated in Cognito but not
    # provisioned in SetuHaul.
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User is not registered in SetuHaul.",
        )

    # 5. Enforce application account status.
    if user.get("user_status") != "ACTIVE":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="SetuHaul account is not active.",
        )

    # 6. Validate the role stored in the application database.
    if user.get("app_role") not in APP_ROLES:
        logger.error(
            "Invalid application role for user ID %s.",
            user.get("user_id"),
        )

        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="User does not have a valid application role.",
        )

    return user


def require_roles(
    *allowed_roles: str,
) -> Callable[..., dict[str, Any]]:
    """
    Create a dependency that permits only specified roles.

    Example:
        Depends(require_roles("ADMIN", "COORDINATOR"))
    """

    if not allowed_roles:
        raise ValueError("At least one permitted role is required.")

    invalid_roles = set(allowed_roles) - APP_ROLES

    if invalid_roles:
        raise ValueError(
            f"Unsupported application roles: {sorted(invalid_roles)}"
        )

    permitted_roles = frozenset(allowed_roles)

    def role_dependency(
        current_user: dict[str, Any] = Depends(get_current_user),
    ) -> dict[str, Any]:

        if current_user["app_role"] not in permitted_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have permission to perform this action.",
            )

        return current_user

    return role_dependency


def authorize_facility_access(
    facility_id: str,
    current_user: dict[str, Any],
    permission: Literal["view", "manage"] = "view",
) -> dict[str, Any]:
    """
    Authorize access to a facility using SetuHaul permissions.

    ADMIN:
        Can access all facilities.

    COORDINATOR:
        Requires explicit facility permission.

    DRIVER:
        Cannot access operations facilities.
    """

    if not facility_id or not facility_id.strip():
        raise ValueError("Facility ID cannot be empty.")

    if permission not in {"view", "manage"}:
        raise ValueError(
            "Facility permission must be 'view' or 'manage'."
        )

    role = current_user.get("app_role")

    # Admin has system-wide facility access.
    if role == "ADMIN":
        return current_user

    # Only Coordinators receive facility assignments.
    if role != "COORDINATOR":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You cannot access operations facilities.",
        )

    permission_column = (
        "can_view" if permission == "view" else "can_manage"
    )

    facility_access = current_user.get(
        "facility_access",
        [],
    )

    has_permission = any(
        access.get("facility_id") == facility_id
        and bool(access.get(permission_column))
        for access in facility_access
    )

    if not has_permission:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not have the required facility permission.",
        )

    return current_user


def require_facility_access(
    permission: Literal["view", "manage"] = "view",
) -> Callable[..., dict[str, Any]]:
    """
    Create a FastAPI dependency for facility-level authorization.
    """

    if permission not in {"view", "manage"}:
        raise ValueError(
            "Facility permission must be 'view' or 'manage'."
        )

    def facility_dependency(
        facility_id: str,
        current_user: dict[str, Any] = Depends(get_current_user),
    ) -> dict[str, Any]:

        return authorize_facility_access(
            facility_id=facility_id,
            current_user=current_user,
            permission=permission,
        )

    return facility_dependency
def authorize_shipment_access(
    shipment_id: str,
    current_user: dict[str, Any],
    permission: Literal["view", "manage", "driver_action"] = "view",
) -> dict[str, Any]:
    """
    Verify that the authenticated user can access a shipment.

    DRIVER:
        Can view or report an exception/ETA for own shipment.

    COORDINATOR:
        Requires facility-level view or management permission.

    ADMIN:
        Can access all shipments.
    """

    if permission not in {"view", "manage", "driver_action"}:
        raise ValueError("Invalid shipment permission.")

    try:
        shipment = get_shipment_by_id(shipment_id)

    except Exception as error:
        logger.exception("Unable to retrieve shipment for authorization.")

        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Unable to verify shipment access.",
        ) from error

    if shipment is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Shipment not found.",
        )

    role = current_user.get("app_role")

    # Admin has system-wide access.
    if role == "ADMIN":
        return shipment

    # Drivers can only access their own assigned shipments.
    if role == "DRIVER":
        if permission not in {"view", "driver_action"}:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Drivers cannot perform this operation.",
            )

        driver_id = current_user.get("driver_id")

        if not driver_id or shipment.get("driver_id") != driver_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You are not authorised to access this shipment.",
            )

        return shipment

    # Coordinators need facility-level permissions.
    if role == "COORDINATOR":
        facility_id = shipment.get("destination_facility_id")

        facility_access = current_user.get(
            "facility_access",
            [],
        )

        required_permission = (
            "can_view" if permission == "view" else "can_manage"
        )

        has_access = any(
            access.get("facility_id") == facility_id
            and bool(access.get(required_permission))
            for access in facility_access
        )

        if not has_access:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have the required facility permission.",
            )

        return shipment

    raise HTTPException(
        status_code=status.HTTP_403_FORBIDDEN,
        detail="Unsupported application role.",
    )


def require_shipment_access(
    permission: Literal["view", "manage", "driver_action"] = "view",
) -> Callable[..., dict[str, Any]]:
    """Create a FastAPI dependency for shipment-level authorization."""

    def shipment_dependency(
        shipment_id: str,
        current_user: dict[str, Any] = Depends(get_current_user),
    ) -> dict[str, Any]:

        authorize_shipment_access(
            shipment_id=shipment_id,
            current_user=current_user,
            permission=permission,
        )

        return current_user

    return shipment_dependency
def require_exception_access() -> Callable[..., dict[str, Any]]:
    """Authorize access to an exception through its shipment."""

    def exception_dependency(
        exception_id: str,
        current_user: dict[str, Any] = Depends(get_current_user),
    ) -> dict[str, Any]:

        try:
            exception = get_exception_by_id(exception_id)

        except Exception as error:
            logger.exception(
                "Unable to retrieve exception for authorization."
            )

            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Unable to verify exception access.",
            ) from error

        if exception is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Exception not found.",
            )

        shipment = authorize_shipment_access(
            shipment_id=exception["shipment_id"],
            current_user=current_user,
            permission="view",
        )

        # Verify that the exception itself belongs to this driver.
        if current_user["app_role"] == "DRIVER":
            if exception.get("driver_id") != current_user.get("driver_id"):
                raise HTTPException(
                    status_code=status.HTTP_403_FORBIDDEN,
                    detail="You are not authorised to access this exception.",
                )

        return current_user

    return exception_dependency
def require_approval_access(
    permission: Literal["view", "manage"] = "view",
) -> Callable[..., dict[str, Any]]:
    """
    Authorize access to an approval through its associated shipment.

    DRIVER:
        Cannot access approval workflows.

    COORDINATOR:
        Requires facility-level permission.

    ADMIN:
        Has system-wide access.
    """

    if permission not in {"view", "manage"}:
        raise ValueError("Invalid approval permission.")

    def approval_dependency(
        approval_request_id: str,
        current_user: dict[str, Any] = Depends(get_current_user),
    ) -> dict[str, Any]:

        role = current_user.get("app_role")

        if role not in {"COORDINATOR", "ADMIN"}:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You cannot access approval workflows.",
            )

        try:
            approval = get_approval_request(approval_request_id)

        except Exception as error:
            logger.exception(
                "Unable to retrieve approval for authorization."
            )

            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Unable to verify approval access.",
            ) from error

        if approval is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Approval request not found.",
            )

        authorize_shipment_access(
            shipment_id=approval["shipment_id"],
            current_user=current_user,
            permission=permission,
        )

        return current_user

    return approval_dependency
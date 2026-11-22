import logging
import sqlite3
import uuid
from datetime import datetime

from database.connection import get_connection

logger = logging.getLogger(__name__)

APP_ROLES = {
    "DRIVER",
    "COORDINATOR",
    "ADMIN",
}

USER_STATUSES = {
    "ACTIVE",
    "INACTIVE",
    "SUSPENDED",
}


def _current_timestamp() -> str:
    return datetime.now().astimezone().isoformat()


def create_app_user(
    cognito_sub: str,
    email: str,
    full_name: str,
    app_role: str,
    driver_id: str | None = None,
    user_status: str = "ACTIVE",
) -> dict:
    """
    Provision a SetuHaul application identity.

    This is an administrative provisioning operation.
    It must not be exposed as an unrestricted public endpoint.
    """

    # 1. Validate mandatory identity fields.
    if not cognito_sub or not cognito_sub.strip():
        raise ValueError("Cognito subject cannot be empty.")

    if not email or not email.strip():
        raise ValueError("Email cannot be empty.")

    if not full_name or not full_name.strip():
        raise ValueError("Full name cannot be empty.")

    # 2. Validate application role.
    if app_role not in APP_ROLES:
        raise ValueError("Invalid application role.")

    # 3. Validate account status.
    if user_status not in USER_STATUSES:
        raise ValueError("Invalid user status.")

    # 4. Normalise input values.
    cognito_sub = cognito_sub.strip()
    email = email.strip().lower()
    full_name = full_name.strip()

    # 5. Validate driver mapping.
    if app_role == "DRIVER":
        if not driver_id or not driver_id.strip():
            raise ValueError(
                "Driver ID is required for DRIVER users."
            )

        driver_id = driver_id.strip()

    elif driver_id is not None:
        raise ValueError(
            "Only DRIVER users can have a driver ID."
        )

    # 6. Generate identifiers and timestamps.
    user_id = uuid.uuid4().hex
    timestamp = _current_timestamp()

    connection = None

    try:
        # 7. Establish database connection.
        connection = get_connection()

        # 8. Insert the application user.
        connection.execute(
            """
            INSERT INTO app_users (
                user_id,
                cognito_sub,
                email,
                full_name,
                app_role,
                driver_id,
                user_status,
                created_at,
                updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                user_id,
                cognito_sub,
                email,
                full_name,
                app_role,
                driver_id,
                user_status,
                timestamp,
                timestamp,
            ),
        )

        # 9. Persist the new application user.
        connection.commit()

        logger.info(
            "Application user provisioned: %s (%s)",
            email,
            app_role,
        )

    except sqlite3.IntegrityError as error:
        if connection is not None:
            connection.rollback()

        logger.warning(
            "Application user provisioning constraint failed."
        )

        raise ValueError(
            "User already exists or an identity relationship is invalid."
        ) from error

    except Exception:
        if connection is not None:
            connection.rollback()

        logger.exception(
            "Application user provisioning failed."
        )
        raise

    finally:
        # 10. Always release the database connection.
        if connection is not None:
            connection.close()

    # 11. Retrieve and return the newly created user.
    created_user = get_app_user_by_cognito_sub(cognito_sub)

    if created_user is None:
        raise RuntimeError(
            "Application user was created but could not be retrieved."
        )

    return created_user

def get_app_user_by_cognito_sub(
    cognito_sub: str,
) -> dict | None:
    """
    Retrieve an application user using the verified Cognito subject.

    Includes facility permissions for COORDINATOR users.
    """

    if not cognito_sub or not cognito_sub.strip():
        raise ValueError("Cognito subject cannot be empty.")

    connection = None

    try:
        connection = get_connection()

        cursor = connection.execute(
            """
            SELECT
                user_id,
                cognito_sub,
                email,
                full_name,
                app_role,
                driver_id,
                user_status,
                created_at,
                updated_at
            FROM app_users
            WHERE cognito_sub = ?
            """,
            (cognito_sub.strip(),),
        )

        row = cursor.fetchone()

        if row is None:
            return None

        user = dict(row)

        user["facility_access"] = []

        if user["app_role"] == "COORDINATOR":
            access_cursor = connection.execute(
                """
                SELECT
                    ufa.facility_id,
                    f.facility_name,
                    ufa.can_view,
                    ufa.can_manage
                FROM user_facility_access ufa
                JOIN facilities f
                    ON f.facility_id = ufa.facility_id
                WHERE ufa.user_id = ?
                ORDER BY ufa.facility_id
                """,
                (user["user_id"],),
            )

            user["facility_access"] = [
                dict(access)
                for access in access_cursor.fetchall()
            ]

        return user

    except Exception:
        logger.exception(
            "Unable to retrieve application user."
        )
        raise

    finally:
        if connection is not None:
            connection.close()


def get_user_facility_access(
    user_id: str,
) -> list[dict]:
    """Retrieve facility permissions for an application user."""

    if not user_id or not user_id.strip():
        raise ValueError("User ID cannot be empty.")

    connection = None

    try:
        connection = get_connection()

        cursor = connection.execute(
            """
            SELECT
                ufa.user_id,
                ufa.facility_id,
                f.facility_name,
                ufa.can_view,
                ufa.can_manage,
                ufa.created_at,
                ufa.updated_at
            FROM user_facility_access ufa
            JOIN facilities f
                ON f.facility_id = ufa.facility_id
            WHERE ufa.user_id = ?
            ORDER BY ufa.facility_id
            """,
            (user_id.strip(),),
        )

        return [
            dict(row)
            for row in cursor.fetchall()
        ]

    except Exception:
        logger.exception(
            "Unable to retrieve facility permissions."
        )
        raise

    finally:
        if connection is not None:
            connection.close()


def set_user_facility_access(
    user_id: str,
    facility_id: str,
    can_view: bool = True,
    can_manage: bool = False,
) -> dict:
    """
    Create or update a coordinator's facility permissions.

    Only COORDINATOR accounts can receive facility assignments.
    """

    if not user_id or not user_id.strip():
        raise ValueError("User ID cannot be empty.")

    if not facility_id or not facility_id.strip():
        raise ValueError("Facility ID cannot be empty.")

    if type(can_view) is not bool or type(can_manage) is not bool:
        raise ValueError("Facility permissions must be boolean values.")

    if can_manage and not can_view:
        raise ValueError(
            "Facility management permission requires view permission."
        )

    connection = None

    try:
        connection = get_connection()

        user = connection.execute(
            """
            SELECT app_role
            FROM app_users
            WHERE user_id = ?
            """,
            (user_id.strip(),),
        ).fetchone()

        if user is None:
            raise ValueError("Application user not found.")

        if user["app_role"] != "COORDINATOR":
            raise ValueError(
                "Facility assignments are only supported for COORDINATOR users."
            )

        timestamp = _current_timestamp()

        connection.execute(
            """
            INSERT INTO user_facility_access (
                user_id,
                facility_id,
                can_view,
                can_manage,
                created_at,
                updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?)

            ON CONFLICT(user_id, facility_id)
            DO UPDATE SET
                can_view = excluded.can_view,
                can_manage = excluded.can_manage,
                updated_at = excluded.updated_at
            """,
            (
                user_id.strip(),
                facility_id.strip(),
                int(can_view),
                int(can_manage),
                timestamp,
                timestamp,
            ),
        )

        connection.commit()

        logger.info(
            "Facility permissions updated for user %s.",
            user_id,
        )

        return {
            "user_id": user_id,
            "facility_id": facility_id,
            "can_view": can_view,
            "can_manage": can_manage,
        }

    except ValueError:
        if connection is not None:
            connection.rollback()
        raise

    except Exception:
        if connection is not None:
            connection.rollback()

        logger.exception(
            "Unable to update facility permissions."
        )
        raise

    finally:
        if connection is not None:
            connection.close()


def remove_user_facility_access(
    user_id: str,
    facility_id: str,
) -> bool:
    """Remove a user's access to a facility."""

    if not user_id or not user_id.strip():
        raise ValueError("User ID cannot be empty.")

    if not facility_id or not facility_id.strip():
        raise ValueError("Facility ID cannot be empty.")

    connection = None

    try:
        connection = get_connection()

        cursor = connection.execute(
            """
            DELETE FROM user_facility_access
            WHERE user_id = ?
              AND facility_id = ?
            """,
            (user_id.strip(), facility_id.strip()),
        )

        connection.commit()

        return cursor.rowcount > 0

    except Exception:
        if connection is not None:
            connection.rollback()

        logger.exception(
            "Unable to remove facility permissions."
        )
        raise

    finally:
        if connection is not None:
            connection.close()


def update_app_user_status(
    user_id: str,
    user_status: str,
) -> bool:
    """Activate, deactivate or suspend an application user."""

    if not user_id or not user_id.strip():
        raise ValueError("User ID cannot be empty.")

    if user_status not in USER_STATUSES:
        raise ValueError("Invalid user status.")

    connection = None

    try:
        connection = get_connection()

        cursor = connection.execute(
            """
            UPDATE app_users
            SET
                user_status = ?,
                updated_at = ?
            WHERE user_id = ?
            """,
            (
                user_status,
                _current_timestamp(),
                user_id.strip(),
            ),
        )

        connection.commit()

        return cursor.rowcount > 0

    except Exception:
        if connection is not None:
            connection.rollback()

        logger.exception(
            "Unable to update application user status."
        )
        raise

    finally:
        if connection is not None:
            connection.close()
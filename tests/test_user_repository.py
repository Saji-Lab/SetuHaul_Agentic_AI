import sqlite3
import uuid
from pathlib import Path

import pytest

from database import connection as db_connection
from repositories import user_repository as repo


@pytest.fixture
def test_db(tmp_path, monkeypatch):
    """Use an isolated copy of the migrated database."""

    source_db = (
        Path(__file__).resolve().parents[1]
        / "database"
        / "setuhaul_freight_operations.db"
    )

    test_db_path = tmp_path / "user_repository_test.db"

    source = sqlite3.connect(source_db)
    target = sqlite3.connect(test_db_path)

    try:
        source.backup(target)
    finally:
        source.close()
        target.close()

    monkeypatch.setattr(db_connection, "DB_PATH", test_db_path)

    return test_db_path


def unique_value():
    return uuid.uuid4().hex


def create_coordinator():
    identifier = unique_value()

    return repo.create_app_user(
        cognito_sub=f"cognito-{identifier}",
        email=f"{identifier}@example.invalid",
        full_name="Test Coordinator",
        app_role="COORDINATOR",
    )


def get_seeded_ids(test_db):
    connection = sqlite3.connect(test_db)

    try:
        driver = connection.execute(
            "SELECT driver_id FROM drivers LIMIT 1"
        ).fetchone()

        facility = connection.execute(
            "SELECT facility_id FROM facilities LIMIT 1"
        ).fetchone()

        assert driver is not None
        assert facility is not None

        return driver[0], facility[0]

    finally:
        connection.close()


def test_create_and_retrieve_coordinator(test_db):
    identifier = unique_value()

    created = repo.create_app_user(
        cognito_sub=f"cognito-{identifier}",
        email=f"{identifier}@example.invalid",
        full_name="Test Coordinator",
        app_role="COORDINATOR",
    )

    retrieved = repo.get_app_user_by_cognito_sub(
        f"cognito-{identifier}"
    )

    assert retrieved is not None
    assert retrieved["user_id"] == created["user_id"]
    assert retrieved["app_role"] == "COORDINATOR"
    assert retrieved["driver_id"] is None
    assert retrieved["user_status"] == "ACTIVE"
    assert retrieved["facility_access"] == []


def test_create_driver_requires_driver_id(test_db):
    with pytest.raises(
        ValueError,
        match="Driver ID is required",
    ):
        repo.create_app_user(
            cognito_sub=f"cognito-{unique_value()}",
            email=f"{unique_value()}@example.invalid",
            full_name="Test Driver",
            app_role="DRIVER",
        )


def test_create_driver_with_existing_driver_mapping(test_db):
    driver_id, _ = get_seeded_ids(test_db)
    identifier = unique_value()

    created = repo.create_app_user(
        cognito_sub=f"cognito-{identifier}",
        email=f"{identifier}@example.invalid",
        full_name="Test Driver",
        app_role="DRIVER",
        driver_id=driver_id,
    )

    assert created["app_role"] == "DRIVER"
    assert created["driver_id"] == driver_id


def test_invalid_application_role_is_rejected(test_db):
    with pytest.raises(
        ValueError,
        match="Invalid application role",
    ):
        repo.create_app_user(
            cognito_sub=f"cognito-{unique_value()}",
            email=f"{unique_value()}@example.invalid",
            full_name="Invalid User",
            app_role="SUPER_ADMIN",
        )


def test_admin_cannot_be_linked_to_driver(test_db):
    _, _ = get_seeded_ids(test_db)
    driver_id, _ = get_seeded_ids(test_db)

    with pytest.raises(
        ValueError,
        match="Only DRIVER users",
    ):
        repo.create_app_user(
            cognito_sub=f"cognito-{unique_value()}",
            email=f"{unique_value()}@example.invalid",
            full_name="Test Admin",
            app_role="ADMIN",
            driver_id=driver_id,
        )


def test_duplicate_cognito_identity_is_rejected(test_db):
    identifier = unique_value()

    payload = {
        "cognito_sub": f"cognito-{identifier}",
        "email": f"{identifier}@example.invalid",
        "full_name": "Test Coordinator",
        "app_role": "COORDINATOR",
    }

    repo.create_app_user(**payload)

    duplicate_payload = {
        **payload,
        "email": f"another-{identifier}@example.invalid",
    }

    with pytest.raises(
        ValueError,
        match="User already exists",
    ):
        repo.create_app_user(**duplicate_payload)


def test_set_and_retrieve_facility_permissions(test_db):
    _, facility_id = get_seeded_ids(test_db)

    coordinator = create_coordinator()

    result = repo.set_user_facility_access(
        user_id=coordinator["user_id"],
        facility_id=facility_id,
        can_view=True,
        can_manage=True,
    )

    assert result["can_view"] is True
    assert result["can_manage"] is True

    access = repo.get_user_facility_access(
        coordinator["user_id"]
    )

    assert len(access) == 1
    assert access[0]["facility_id"] == facility_id
    assert access[0]["can_view"] == 1
    assert access[0]["can_manage"] == 1


def test_facility_permissions_can_be_updated(test_db):
    _, facility_id = get_seeded_ids(test_db)

    coordinator = create_coordinator()

    repo.set_user_facility_access(
        coordinator["user_id"],
        facility_id,
        can_view=True,
        can_manage=True,
    )

    repo.set_user_facility_access(
        coordinator["user_id"],
        facility_id,
        can_view=True,
        can_manage=False,
    )

    access = repo.get_user_facility_access(
        coordinator["user_id"]
    )

    assert len(access) == 1
    assert access[0]["can_view"] == 1
    assert access[0]["can_manage"] == 0


def test_admin_cannot_receive_facility_assignment(test_db):
    _, facility_id = get_seeded_ids(test_db)

    identifier = unique_value()

    admin = repo.create_app_user(
        cognito_sub=f"cognito-{identifier}",
        email=f"{identifier}@example.invalid",
        full_name="Test Admin",
        app_role="ADMIN",
    )

    with pytest.raises(
        ValueError,
        match="only supported for COORDINATOR",
    ):
        repo.set_user_facility_access(
            admin["user_id"],
            facility_id,
            can_view=True,
            can_manage=True,
        )


def test_management_requires_view_permission(test_db):
    _, facility_id = get_seeded_ids(test_db)

    coordinator = create_coordinator()

    with pytest.raises(
        ValueError,
        match="requires view permission",
    ):
        repo.set_user_facility_access(
            coordinator["user_id"],
            facility_id,
            can_view=False,
            can_manage=True,
        )


def test_facility_permission_can_be_removed(test_db):
    _, facility_id = get_seeded_ids(test_db)

    coordinator = create_coordinator()

    repo.set_user_facility_access(
        coordinator["user_id"],
        facility_id,
        can_view=True,
        can_manage=False,
    )

    removed = repo.remove_user_facility_access(
        coordinator["user_id"],
        facility_id,
    )

    assert removed is True

    removed_again = repo.remove_user_facility_access(
        coordinator["user_id"],
        facility_id,
    )

    assert removed_again is False


def test_user_can_be_suspended(test_db):
    coordinator = create_coordinator()

    updated = repo.update_app_user_status(
        coordinator["user_id"],
        "SUSPENDED",
    )

    assert updated is True

    retrieved = repo.get_app_user_by_cognito_sub(
        coordinator["cognito_sub"]
    )

    # Confirm that the user was successfully retrieved.
    assert retrieved is not None

    # Now safely access the returned dictionary.
    assert retrieved["user_status"] == "SUSPENDED"


def test_invalid_user_status_is_rejected(test_db):
    coordinator = create_coordinator()

    with pytest.raises(
        ValueError,
        match="Invalid user status",
    ):
        repo.update_app_user_status(
            coordinator["user_id"],
            "BLOCKED",
        )


def test_unknown_cognito_identity_returns_none(test_db):
    result = repo.get_app_user_by_cognito_sub(
        f"unknown-{unique_value()}"
    )

    assert result is None
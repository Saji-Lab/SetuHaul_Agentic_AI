
import sqlite3

import pytest

from database.connection import DB_PATH
from repositories import approval_repository
from repositories import booking_repository

from repositories.approval_repository import (
    create_approval_request,
    update_approval_status,
)

from repositories.booking_repository import (
    create_appointment_from_approval,
)


@pytest.fixture
def test_database(tmp_path, monkeypatch):
    """
    Create an isolated copy of the operational database.
    Tests will never modify the original database.
    """

    test_db_path = tmp_path / "test_setuhaul.db"

    source = sqlite3.connect(DB_PATH)
    destination = sqlite3.connect(test_db_path)

    try:
        source.backup(destination)
    finally:
        source.close()
        destination.close()

    def get_test_connection():
        connection = sqlite3.connect(
            test_db_path,
            timeout=10,
        )
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys = ON")
        return connection

    # Redirect both repositories to the temporary database.
    monkeypatch.setattr(
        approval_repository,
        "get_connection",
        get_test_connection,
    )

    monkeypatch.setattr(
        booking_repository,
        "get_connection",
        get_test_connection,
    )

    return get_test_connection


def _find_compatible_booking_candidate(get_connection):
    """
    Find a shipment and slot that pass the actual
    booking eligibility validations.
    """

    connection = get_connection()

    try:
        candidates = connection.execute(
            """
            SELECT
                s.shipment_id,
                sl.slot_id
            FROM shipments s
            JOIN vehicles v
                ON v.vehicle_id = s.vehicle_id
            JOIN appointment_slots sl
                ON sl.facility_id = s.destination_facility_id
            WHERE sl.slot_status = 'OPEN'
              AND v.active_flag = 1
              AND s.current_status NOT IN (
                  'COMPLETED',
                  'CANCELLED'
              )
              AND NOT EXISTS (
                  SELECT 1
                  FROM appointments a
                  WHERE a.slot_id = sl.slot_id
                    AND a.appointment_status IN (
                        'PENDING_CONFIRMATION',
                        'CONFIRMED',
                        'IN_PROGRESS'
                    )
              )
              AND NOT EXISTS (
                  SELECT 1
                  FROM appointments a
                  WHERE a.shipment_id = s.shipment_id
                    AND a.is_current = 1
                    AND a.appointment_status IN (
                        'PENDING_CONFIRMATION',
                        'CONFIRMED',
                        'IN_PROGRESS'
                    )
              )
            ORDER BY
                sl.slot_start_ts,
                s.shipment_id
            """
        ).fetchall()

        for row in candidates:

            candidate = dict(row)

            approval_context = {
                "shipment_id": candidate["shipment_id"],
                "proposed_slot_id": candidate["slot_id"],
            }

            try:
                booking_repository._validate_booking_eligibility(
                    connection,
                    approval_context,
                )

                return candidate

            except ValueError:
                # Try the next shipment-slot combination.
                continue

        pytest.fail(
            "No compatible shipment and slot combination "
            "was found in the test database."
        )

    finally:
        connection.close()


def _create_approval_request(
    shipment_id,
    slot_id,
    approve=False,
):
    """
    Create a test approval request.
    Optionally approve it before returning.
    """

    created = create_approval_request(
        shipment_id=shipment_id,
        requested_action="CREATE_APPOINTMENT",
        proposed_slot_id=slot_id,
        request_reason="Booking repository test.",
        risk_level="LOW",
        request_context={
            "eta_confidence": "HIGH",
            "test_request": True,
        },
        requested_by="TEST_COORDINATOR",
    )

    request_id = created["approval_request_id"]

    if approve:
        update_approval_status(
            approval_request_id=request_id,
            decision="APPROVED",
            reviewed_by="TEST_MANAGER",
            review_comments="Approved for testing.",
        )

    return request_id


def test_approved_request_creates_appointment(test_database):

    candidate = _find_compatible_booking_candidate(
        test_database
    )

    request_id = _create_approval_request(
        shipment_id=candidate["shipment_id"],
        slot_id=candidate["slot_id"],
        approve=True,
    )

    result = create_appointment_from_approval(
        approval_request_id=request_id,
        performed_by="TEST_MANAGER",
    )

    assert result["booking_created"] is True
    assert result["shipment_id"] == candidate["shipment_id"]
    assert result["slot_id"] == candidate["slot_id"]
    assert result["appointment_status"] == "PENDING_CONFIRMATION"
    assert result["appointment_id"]
    assert result["audit_event_id"]


def test_unapproved_request_cannot_create_appointment(test_database):

    candidate = _find_compatible_booking_candidate(
        test_database
    )

    request_id = _create_approval_request(
        shipment_id=candidate["shipment_id"],
        slot_id=candidate["slot_id"],
        approve=False,
    )

    with pytest.raises(
        ValueError,
        match="not approved",
    ):
        create_appointment_from_approval(
            approval_request_id=request_id,
            performed_by="TEST_MANAGER",
        )


def test_same_request_cannot_create_two_appointments(test_database):

    candidate = _find_compatible_booking_candidate(
        test_database
    )

    request_id = _create_approval_request(
        shipment_id=candidate["shipment_id"],
        slot_id=candidate["slot_id"],
        approve=True,
    )

    first_booking = create_appointment_from_approval(
        approval_request_id=request_id,
        performed_by="TEST_MANAGER",
    )

    assert first_booking["booking_created"] is True

    # The second attempt must fail because the slot is occupied.
    with pytest.raises(
        ValueError,
        match="Proposed slot is already occupied",
    ):
        create_appointment_from_approval(
            approval_request_id=request_id,
            performed_by="TEST_MANAGER",
        )


def test_booking_requires_approval_request_id():

    with pytest.raises(
        ValueError,
        match="Approval request ID",
    ):
        create_appointment_from_approval(
            approval_request_id="",
            performed_by="TEST_MANAGER",
        )


def test_booking_requires_performed_by():

    with pytest.raises(
        ValueError,
        match="Performed by",
    ):
        create_appointment_from_approval(
            approval_request_id="TEST-ID",
            performed_by="",
        )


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
     reschedule_appointment_from_approval,
    cancel_appointment_from_approval,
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
    requested_action="CREATE_APPOINTMENT",
    request_context=None,
):
    """
    Create a test approval request.
    Optionally approve it before returning.
    """

    if request_context is None:
        request_context = {
            "eta_confidence": "HIGH",
            "test_request": True,
        }

    created = create_approval_request(
        shipment_id=shipment_id,
        requested_action=requested_action,
        proposed_slot_id=slot_id,
        request_reason="Appointment workflow test.",
        risk_level="LOW",
        request_context=request_context,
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
def _find_reschedule_candidate(get_connection):
    connection = get_connection()

    try:
        candidates = connection.execute(
            """
            SELECT
                a.appointment_id,
                a.shipment_id,
                a.slot_id AS old_slot_id,
                new_slot.slot_id AS new_slot_id
            FROM appointments a
            JOIN shipments s
                ON s.shipment_id = a.shipment_id
            JOIN appointment_slots new_slot
                ON new_slot.facility_id =
                   s.destination_facility_id
            WHERE a.is_current = 1
              AND a.appointment_status IN (
                  'PENDING_CONFIRMATION',
                  'CONFIRMED'
              )
              AND new_slot.slot_status = 'OPEN'
              AND new_slot.slot_id != a.slot_id
              AND NOT EXISTS (
                  SELECT 1
                  FROM appointments occupied
                  WHERE occupied.slot_id = new_slot.slot_id
                    AND occupied.appointment_status IN (
                        'PENDING_CONFIRMATION',
                        'CONFIRMED',
                        'IN_PROGRESS'
                    )
              )
            ORDER BY
                new_slot.slot_start_ts,
                a.appointment_id
            """
        ).fetchall()

        for row in candidates:
            candidate = dict(row)

            try:
                booking_repository._validate_booking_eligibility(
                    connection,
                    {
                        "shipment_id": candidate["shipment_id"],
                        "proposed_slot_id": candidate["new_slot_id"],
                    },
                )
                return candidate

            except ValueError:
                continue

        pytest.fail(
            "No compatible rescheduling candidate was found."
        )

    finally:
        connection.close()


def _find_cancellation_candidate(get_connection):
    connection = get_connection()

    try:
        row = connection.execute(
            """
            SELECT
                appointment_id,
                shipment_id,
                slot_id
            FROM appointments
            WHERE is_current = 1
              AND appointment_status IN (
                  'PENDING_CONFIRMATION',
                  'CONFIRMED'
              )
            ORDER BY appointment_id
            LIMIT 1
            """
        ).fetchone()

        if row is None:
            pytest.fail(
                "No cancellable appointment was found."
            )

        return dict(row)

    finally:
        connection.close()

def test_approved_reschedule_replaces_old_appointment(test_database):
    candidate = _find_reschedule_candidate(test_database)

    request_id = _create_approval_request(
        shipment_id=candidate["shipment_id"],
        slot_id=candidate["new_slot_id"],
        approve=True,
        requested_action="RESCHEDULE_APPOINTMENT",
        request_context={
            "appointment_id": candidate["appointment_id"],
            "reason": "Driver ETA changed.",
        },
    )

    result = reschedule_appointment_from_approval(
        approval_request_id=request_id,
        performed_by="TEST_MANAGER",
    )

    assert result["booking_created"] is True
    assert result["previous_appointment_id"] == candidate["appointment_id"]
    assert result["slot_id"] == candidate["new_slot_id"]

    connection = test_database()

    try:
        old_appointment = connection.execute(
            """
            SELECT appointment_status, is_current
            FROM appointments
            WHERE appointment_id = ?
            """,
            (candidate["appointment_id"],),
        ).fetchone()

        new_appointment = connection.execute(
            """
            SELECT
                appointment_status,
                is_current,
                replaced_appointment_id
            FROM appointments
            WHERE appointment_id = ?
            """,
            (result["appointment_id"],),
        ).fetchone()

        assert old_appointment["appointment_status"] == "CANCELLED"
        assert old_appointment["is_current"] == 0

        assert new_appointment["appointment_status"] == "PENDING_CONFIRMATION"
        assert new_appointment["is_current"] == 1
        assert new_appointment["replaced_appointment_id"] == candidate["appointment_id"]

        audit = connection.execute(
            """
            SELECT event_type
            FROM audit_events
            WHERE audit_event_id = ?
            """,
            (result["audit_event_id"],),
        ).fetchone()

        assert audit["event_type"] == "APPOINTMENT_RESCHEDULED"

    finally:
        connection.close()


def test_unapproved_reschedule_is_rejected(test_database):
    candidate = _find_reschedule_candidate(test_database)

    request_id = _create_approval_request(
        shipment_id=candidate["shipment_id"],
        slot_id=candidate["new_slot_id"],
        approve=False,
        requested_action="RESCHEDULE_APPOINTMENT",
        request_context={
            "appointment_id": candidate["appointment_id"],
            "reason": "Driver ETA changed.",
        },
    )

    with pytest.raises(ValueError, match="not approved"):
        reschedule_appointment_from_approval(
            approval_request_id=request_id,
            performed_by="TEST_MANAGER",
        )


def test_reschedule_cannot_execute_twice(test_database):
    candidate = _find_reschedule_candidate(test_database)

    request_id = _create_approval_request(
        shipment_id=candidate["shipment_id"],
        slot_id=candidate["new_slot_id"],
        approve=True,
        requested_action="RESCHEDULE_APPOINTMENT",
        request_context={
            "appointment_id": candidate["appointment_id"],
            "reason": "Driver ETA changed.",
        },
    )

    first_result = reschedule_appointment_from_approval(
        approval_request_id=request_id,
        performed_by="TEST_MANAGER",
    )

    assert first_result["booking_created"] is True

    with pytest.raises(ValueError, match="already been executed"):
        reschedule_appointment_from_approval(
            approval_request_id=request_id,
            performed_by="TEST_MANAGER",
        )

def test_approved_cancellation_preserves_appointment_history(test_database):
    candidate = _find_cancellation_candidate(test_database)

    request_id = _create_approval_request(
        shipment_id=candidate["shipment_id"],
        slot_id=None,
        approve=True,
        requested_action="CANCEL_APPOINTMENT",
        request_context={
            "appointment_id": candidate["appointment_id"],
            "reason": "Customer cancelled shipment.",
        },
    )

    result = cancel_appointment_from_approval(
        approval_request_id=request_id,
        performed_by="TEST_MANAGER",
    )

    assert result["booking_cancelled"] is True

    connection = test_database()

    try:
        appointment = connection.execute(
            """
            SELECT
                appointment_status,
                is_current,
                cancellation_reason,
                cancelled_at
            FROM appointments
            WHERE appointment_id = ?
            """,
            (candidate["appointment_id"],),
        ).fetchone()

        assert appointment is not None
        assert appointment["appointment_status"] == "CANCELLED"
        assert appointment["is_current"] == 0
        assert appointment["cancellation_reason"] == "Customer cancelled shipment."
        assert appointment["cancelled_at"] is not None

        audit = connection.execute(
            """
            SELECT event_type
            FROM audit_events
            WHERE audit_event_id = ?
            """,
            (result["audit_event_id"],),
        ).fetchone()

        assert audit["event_type"] == "APPOINTMENT_CANCELLED"

    finally:
        connection.close()


def test_unapproved_cancellation_is_rejected(test_database):
    candidate = _find_cancellation_candidate(test_database)

    request_id = _create_approval_request(
        shipment_id=candidate["shipment_id"],
        slot_id=None,
        approve=False,
        requested_action="CANCEL_APPOINTMENT",
        request_context={
            "appointment_id": candidate["appointment_id"],
            "reason": "Customer cancelled shipment.",
        },
    )

    with pytest.raises(ValueError, match="not approved"):
        cancel_appointment_from_approval(
            approval_request_id=request_id,
            performed_by="TEST_MANAGER",
        )


def test_cancellation_cannot_execute_twice(test_database):
    candidate = _find_cancellation_candidate(test_database)

    request_id = _create_approval_request(
        shipment_id=candidate["shipment_id"],
        slot_id=None,
        approve=True,
        requested_action="CANCEL_APPOINTMENT",
        request_context={
            "appointment_id": candidate["appointment_id"],
            "reason": "Customer cancelled shipment.",
        },
    )

    first_result = cancel_appointment_from_approval(
        approval_request_id=request_id,
        performed_by="TEST_MANAGER",
    )

    assert first_result["booking_cancelled"] is True

    with pytest.raises(ValueError, match="already been executed"):
        cancel_appointment_from_approval(
            approval_request_id=request_id,
            performed_by="TEST_MANAGER",
        )

def _prepare_in_progress_appointment(get_connection):
    connection = get_connection()

    try:
        appointment = connection.execute("""
            SELECT
                a.appointment_id,
                a.shipment_id,
                sl.facility_id
            FROM appointments a
            JOIN appointment_slots sl
                ON sl.slot_id = a.slot_id
            WHERE a.is_current = 1
              AND a.appointment_status IN (
                  'PENDING_CONFIRMATION',
                  'CONFIRMED'
              )
            LIMIT 1
        """).fetchone()

        if appointment is None:
            pytest.fail("No eligible appointment found for testing.")

        new_slot = connection.execute("""
            SELECT sl.slot_id
            FROM appointment_slots sl
            WHERE sl.facility_id = ?
              AND sl.slot_status = 'OPEN'
              AND NOT EXISTS (
                  SELECT 1
                  FROM appointments a
                  WHERE a.slot_id = sl.slot_id
                    AND a.is_current = 1
                    AND a.appointment_status IN (
                        'PENDING_CONFIRMATION',
                        'CONFIRMED',
                        'IN_PROGRESS'
                    )
              )
            LIMIT 1
        """, (appointment["facility_id"],)).fetchone()

        if new_slot is None:
            pytest.fail("No replacement slot found for testing.")

        connection.execute("""
            UPDATE appointments
            SET appointment_status = 'IN_PROGRESS'
            WHERE appointment_id = ?
        """, (appointment["appointment_id"],))

        connection.commit()

        return (
            appointment["appointment_id"],
            appointment["shipment_id"],
            new_slot["slot_id"],
        )

    finally:
        connection.close()

def test_in_progress_appointment_cannot_be_rescheduled(test_database):

    appointment_id, shipment_id, new_slot_id = (
        _prepare_in_progress_appointment(
            booking_repository.get_connection
        )
    )

    approval_id = _create_approval_request(
        shipment_id=shipment_id,
        slot_id=new_slot_id,
        approve=True,
        requested_action="RESCHEDULE_APPOINTMENT",
        request_context={
            "appointment_id": appointment_id,
            "reason": "Testing in-progress restriction."
        },
    )

    with pytest.raises(ValueError, match="in progress"):
        reschedule_appointment_from_approval(
            approval_request_id=approval_id,
            performed_by="TEST_COORDINATOR",
        )

def test_in_progress_appointment_cannot_be_cancelled(test_database):

    appointment_id, shipment_id, _ = (
        _prepare_in_progress_appointment(
            booking_repository.get_connection
        )
    )

    approval_id = _create_approval_request(
        shipment_id=shipment_id,
        slot_id=None,
        approve=True,
        requested_action="CANCEL_APPOINTMENT",
        request_context={
            "appointment_id": appointment_id,
            "reason": "Testing in-progress cancellation restriction."
        },
    )

    with pytest.raises(ValueError, match="in progress"):
        cancel_appointment_from_approval(
            approval_request_id=approval_id,
            performed_by="TEST_COORDINATOR",
        )

def test_reschedule_rejected_if_replacement_slot_becomes_occupied(
    test_database,
):
    connection = booking_repository.get_connection()

    try:
        candidates = connection.execute("""
            SELECT
                a.appointment_id,
                a.shipment_id,
                a.appointment_status,
                a.slot_id AS old_slot_id,
                s.destination_facility_id,
                new_slot.slot_id AS new_slot_id
            FROM appointments a
            JOIN shipments s
                ON s.shipment_id = a.shipment_id
            JOIN appointment_slots old_slot
                ON old_slot.slot_id = a.slot_id
            JOIN appointment_slots new_slot
                ON new_slot.facility_id = old_slot.facility_id
            WHERE a.is_current = 1
              AND a.appointment_status IN (
                  'PENDING_CONFIRMATION', 'CONFIRMED'
              )
              AND new_slot.slot_status = 'OPEN'
              AND new_slot.slot_id != a.slot_id
              AND NOT EXISTS (
                  SELECT 1
                  FROM appointments occupied
                  WHERE occupied.slot_id = new_slot.slot_id
                    AND occupied.appointment_status IN (
                        'PENDING_CONFIRMATION',
                        'CONFIRMED',
                        'IN_PROGRESS'
                    )
              )
              AND NOT EXISTS (
                  SELECT 1
                  FROM appointments current_booking
                  WHERE current_booking.shipment_id = a.shipment_id
                    AND current_booking.is_current = 1
                    AND current_booking.appointment_status IN (
                        'PENDING_CONFIRMATION',
                        'CONFIRMED',
                        'IN_PROGRESS'
                    )
                    AND current_booking.appointment_id != a.appointment_id
              )
        """).fetchall()

        candidate = None

        for row in candidates:
            try:
                booking_repository._validate_booking_eligibility(
                    connection,
                    {
                        "shipment_id": row["shipment_id"],
                        "proposed_slot_id": row["new_slot_id"],
                    },
                )
                candidate = dict(row)
                break
            except ValueError:
                continue

        if candidate is None:
            pytest.fail("No valid rescheduling candidate found.")

        competing_shipment = connection.execute("""
            SELECT s.shipment_id
            FROM shipments s
            WHERE s.destination_facility_id = ?
              AND s.shipment_id != ?
              AND s.current_status NOT IN ('COMPLETED', 'CANCELLED')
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
            LIMIT 1
        """, (
            candidate["destination_facility_id"],
            candidate["shipment_id"],
        )).fetchone()

        if competing_shipment is None:
            pytest.fail("No competing shipment found for this test.")

        old_appointment_id = candidate["appointment_id"]
        shipment_id = candidate["shipment_id"]
        new_slot_id = candidate["new_slot_id"]

        connection.close()
        connection = None

        approval_id = _create_approval_request(
            shipment_id=shipment_id,
            slot_id=new_slot_id,
            approve=True,
            requested_action="RESCHEDULE_APPOINTMENT",
            request_context={
                "appointment_id": old_appointment_id,
                "reason": "Testing slot conflict after approval.",
            },
        )

        connection = booking_repository.get_connection()

        timestamp = "2026-11-17T10:00:00+05:30"

        connection.execute("""
            INSERT INTO appointments (
                appointment_id,
                shipment_id,
                slot_id,
                appointment_status,
                booking_source,
                is_current,
                booked_at,
                updated_at
            )
            VALUES (?, ?, ?, 'CONFIRMED', 'PLANNER', 1, ?, ?)
        """, (
            "APT-TEST-COMPETITOR",
            competing_shipment["shipment_id"],
            new_slot_id,
            timestamp,
            timestamp,
        ))

        connection.commit()

        original_before = connection.execute("""
            SELECT appointment_status, is_current, slot_id
            FROM appointments
            WHERE appointment_id = ?
        """, (old_appointment_id,)).fetchone()

        assert original_before["is_current"] == 1

        connection.close()
        connection = None

        with pytest.raises(
            ValueError,
            match="Replacement slot is already occupied",
        ):
            reschedule_appointment_from_approval(
                approval_request_id=approval_id,
                performed_by="TEST_COORDINATOR",
            )

        connection = booking_repository.get_connection()

        original_after = connection.execute("""
            SELECT appointment_status, is_current, slot_id
            FROM appointments
            WHERE appointment_id = ?
        """, (old_appointment_id,)).fetchone()

        assert original_after["appointment_status"] == (
            original_before["appointment_status"]
        )
        assert original_after["is_current"] == 1
        assert original_after["slot_id"] == candidate["old_slot_id"]

        audit = connection.execute("""
            SELECT audit_event_id
            FROM audit_events
            WHERE approval_request_id = ?
              AND event_type = 'APPOINTMENT_RESCHEDULED'
        """, (approval_id,)).fetchone()

        assert audit is None

    finally:
        if connection is not None:
            connection.close()

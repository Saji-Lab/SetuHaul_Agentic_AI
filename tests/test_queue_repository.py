
import shutil
import sqlite3

import pytest

from database.connection import DB_PATH
from repositories import checkin_repository, queue_repository


@pytest.fixture
def test_database(tmp_path, monkeypatch):

    test_db = tmp_path / "test_setuhaul.db"

    source = sqlite3.connect(DB_PATH)
    destination = sqlite3.connect(test_db)

    source.backup(destination)

    source.close()
    destination.close()

    def get_test_connection():
        connection = sqlite3.connect(test_db)
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys = ON")
        return connection

    monkeypatch.setattr(
        checkin_repository,
        "get_connection",
        get_test_connection,
    )

    monkeypatch.setattr(
        queue_repository,
        "get_connection",
        get_test_connection,
    )

    return test_db


def _prepare_checked_in_shipment(test_database):

    connection = sqlite3.connect(test_database)
    connection.row_factory = sqlite3.Row

    shipment = connection.execute(
        """
        SELECT
            s.shipment_id,
            s.destination_facility_id,
            sl.slot_start_ts
        FROM shipments s
        JOIN appointments ap
            ON ap.shipment_id = s.shipment_id
        JOIN appointment_slots sl
            ON sl.slot_id = ap.slot_id
        WHERE ap.is_current = 1
          AND ap.appointment_status IN (
              'PENDING_CONFIRMATION',
              'CONFIRMED'
          )
          AND s.current_status IN (
              'PLANNED',
              'ASSIGNED',
              'IN_TRANSIT'
          )
          AND NOT EXISTS (
              SELECT 1
              FROM facility_checkins fc
              WHERE fc.shipment_id = s.shipment_id
          )
        LIMIT 1
        """
    ).fetchone()

    connection.close()

    if shipment is None:
        pytest.skip("No eligible shipment available in test database.")

    checkin_repository.record_gate_checkin(
        shipment_id=shipment["shipment_id"],
        facility_id=shipment["destination_facility_id"],
        gate_in_ts=shipment["slot_start_ts"],
    )

    return dict(shipment)


def test_add_shipment_to_queue(test_database):

    shipment = _prepare_checked_in_shipment(test_database)

    result = queue_repository.add_shipment_to_queue(
        shipment_id=shipment["shipment_id"],
        queue_state="WAITING_LATE",
    )

    assert result["shipment_id"] == shipment["shipment_id"]
    assert result["facility_id"] == shipment["destination_facility_id"]
    assert result["queue_state"] == "WAITING_LATE"
    assert result["queue_position"] >= 1
    assert result["shipment_status"] == "WAITING"


def test_duplicate_queue_entry_rejected(test_database):

    shipment = _prepare_checked_in_shipment(test_database)

    queue_repository.add_shipment_to_queue(
        shipment_id=shipment["shipment_id"],
        queue_state="WAITING_EARLY",
    )

    with pytest.raises(
        ValueError,
        match="already queued",
    ):
        queue_repository.add_shipment_to_queue(
            shipment_id=shipment["shipment_id"],
            queue_state="WAITING_EARLY",
        )


def test_queue_entry_requires_checkin():

    with pytest.raises(
        ValueError,
        match="Gate check-in is required",
    ):
        queue_repository.add_shipment_to_queue(
            shipment_id="SHP9999",
            queue_state="WAITING_EARLY",
        )


def test_invalid_queue_state_rejected(test_database):

    shipment = _prepare_checked_in_shipment(test_database)

    with pytest.raises(
        ValueError,
        match="Invalid queue state",
    ):
        queue_repository.add_shipment_to_queue(
            shipment_id=shipment["shipment_id"],
            queue_state="INVALID",
        )


def test_missing_shipment_id_rejected():

    with pytest.raises(
        ValueError,
        match="Shipment ID cannot be empty",
    ):
        queue_repository.add_shipment_to_queue(
            shipment_id="",
            queue_state="WAITING_EARLY",
        )


def test_get_facility_queue(test_database):

    shipment = _prepare_checked_in_shipment(test_database)

    queue_repository.add_shipment_to_queue(
        shipment_id=shipment["shipment_id"],
        queue_state="WAITING_EARLY",
    )

    result = queue_repository.get_facility_queue(
        shipment["destination_facility_id"]
    )

    assert isinstance(result, list)

    matching_shipments = [
        item for item in result
        if item["shipment_id"] == shipment["shipment_id"]
    ]

    assert len(matching_shipments) == 1
    assert matching_shipments[0]["queue_state"] == "WAITING_EARLY"


def test_missing_facility_id_rejected():

    with pytest.raises(
        ValueError,
        match="Facility ID cannot be empty",
    ):
        queue_repository.get_facility_queue("")


import sqlite3
import pytest

from database.connection import DB_PATH
from repositories import checkin_repository


@pytest.fixture
def test_database(tmp_path, monkeypatch):

    test_db_path = tmp_path / "test_setuhaul.db"

    source = sqlite3.connect(DB_PATH)
    destination = sqlite3.connect(test_db_path)

    source.backup(destination)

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

    monkeypatch.setattr(
        checkin_repository,
        "get_connection",
        get_test_connection,
    )

    return test_db_path


def _get_eligible_shipment(test_database):

    connection = sqlite3.connect(test_database)
    connection.row_factory = sqlite3.Row

    result = connection.execute(
        """
        SELECT
            s.shipment_id,
            s.destination_facility_id,
            sl.slot_start_ts,
            sl.slot_end_ts
        FROM shipments s
        JOIN appointments ap
            ON ap.shipment_id = s.shipment_id
        JOIN appointment_slots sl
            ON sl.slot_id = ap.slot_id
        WHERE s.current_status IN (
            'PLANNED', 'ASSIGNED', 'IN_TRANSIT'
        )
          AND ap.is_current = 1
          AND ap.appointment_status IN (
              'PENDING_CONFIRMATION', 'CONFIRMED'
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

    assert result is not None, "No eligible shipment found."

    return dict(result)


def test_record_gate_checkin(test_database):

    shipment = _get_eligible_shipment(test_database)

    result = checkin_repository.record_gate_checkin(
        shipment_id=shipment["shipment_id"],
        facility_id=shipment["destination_facility_id"],
        gate_in_ts=shipment["slot_start_ts"],
        notes="Truck arrived at gate.",
    )

    assert result["shipment_id"] == shipment["shipment_id"]
    assert result["arrival_state"] == "ON_TIME"
    assert result["queue_state"] == "NOT_QUEUED"
    assert result["shipment_status"] == "AT_GATE"


def test_early_arrival(test_database):

    shipment = _get_eligible_shipment(test_database)

    from datetime import datetime, timedelta

    slot_start = datetime.fromisoformat(
        shipment["slot_start_ts"]
    )

    early_arrival = (
        slot_start - timedelta(minutes=15)
    ).isoformat()

    result = checkin_repository.record_gate_checkin(
        shipment_id=shipment["shipment_id"],
        facility_id=shipment["destination_facility_id"],
        gate_in_ts=early_arrival,
    )

    assert result["arrival_state"] == "EARLY"


def test_late_arrival(test_database):

    shipment = _get_eligible_shipment(test_database)

    from datetime import datetime, timedelta

    slot_end = datetime.fromisoformat(
        shipment["slot_end_ts"]
    )

    late_arrival = (
        slot_end + timedelta(minutes=10)
    ).isoformat()

    result = checkin_repository.record_gate_checkin(
        shipment_id=shipment["shipment_id"],
        facility_id=shipment["destination_facility_id"],
        gate_in_ts=late_arrival,
    )

    assert result["arrival_state"] == "LATE"


def test_duplicate_checkin_rejected(test_database):

    shipment = _get_eligible_shipment(test_database)

    kwargs = {
        "shipment_id": shipment["shipment_id"],
        "facility_id": shipment["destination_facility_id"],
        "gate_in_ts": shipment["slot_start_ts"],
    }

    checkin_repository.record_gate_checkin(**kwargs)

    with pytest.raises(
        ValueError,
        match="already exists",
    ):
        checkin_repository.record_gate_checkin(**kwargs)


def test_wrong_facility_rejected(test_database):

    shipment = _get_eligible_shipment(test_database)

    wrong_facility = (
        "FAC-GGN-01"
        if shipment["destination_facility_id"] != "FAC-GGN-01"
        else "FAC-JAI-01"
    )

    with pytest.raises(
        ValueError,
        match="does not match",
    ):
        checkin_repository.record_gate_checkin(
            shipment_id=shipment["shipment_id"],
            facility_id=wrong_facility,
            gate_in_ts=shipment["slot_start_ts"],
        )


def test_nonexistent_shipment_rejected(test_database):

    with pytest.raises(
        ValueError,
        match="Shipment does not exist",
    ):
        checkin_repository.record_gate_checkin(
            shipment_id="SHP9999",
            facility_id="FAC-JAI-01",
            gate_in_ts="2026-08-04T10:00:00+05:30",
        )


def test_invalid_timestamp_rejected(test_database):

    shipment = _get_eligible_shipment(test_database)

    with pytest.raises(
        ValueError,
        match="valid ISO-8601",
    ):
        checkin_repository.record_gate_checkin(
            shipment_id=shipment["shipment_id"],
            facility_id=shipment["destination_facility_id"],
            gate_in_ts="not-a-date",
        )


def test_timezone_required(test_database):

    shipment = _get_eligible_shipment(test_database)

    with pytest.raises(
        ValueError,
        match="timezone",
    ):
        checkin_repository.record_gate_checkin(
            shipment_id=shipment["shipment_id"],
            facility_id=shipment["destination_facility_id"],
            gate_in_ts="2026-08-04T10:00:00",
        )


def test_shipment_status_updated(test_database):

    shipment = _get_eligible_shipment(test_database)

    checkin_repository.record_gate_checkin(
        shipment_id=shipment["shipment_id"],
        facility_id=shipment["destination_facility_id"],
        gate_in_ts=shipment["slot_start_ts"],
    )

    connection = sqlite3.connect(test_database)

    result = connection.execute(
        """
        SELECT current_status
        FROM shipments
        WHERE shipment_id = ?
        """,
        (shipment["shipment_id"],),
    ).fetchone()

    connection.close()

    assert result[0] == "AT_GATE"


import shutil
import sqlite3

import pytest

from database.connection import DB_PATH
from repositories import dock_repository


@pytest.fixture
def test_database(tmp_path, monkeypatch):

    test_db_path = tmp_path / "test_setuhaul.db"

    source_connection = sqlite3.connect(DB_PATH)
    target_connection = sqlite3.connect(test_db_path)

    source_connection.backup(target_connection)

    source_connection.close()
    target_connection.close()

    def get_test_connection():

        connection = sqlite3.connect(
            test_db_path,
            timeout=10,
        )
        connection.row_factory = sqlite3.Row
        connection.execute("PRAGMA foreign_keys = ON")
        return connection

    monkeypatch.setattr(
        dock_repository,
        "get_connection",
        get_test_connection,
    )

    return get_test_connection


def find_waiting_candidate(get_connection):

    connection = get_connection()

    try:
        rows = connection.execute(
            """
            SELECT
                fc.shipment_id,
                fc.facility_id,
                s.required_dock_type,
                s.load_weight_kg,
                s.temperature_control_required,
                s.vehicle_id,
                v.capacity_kg,
                v.refrigeration_capable,
                d.dock_id
            FROM facility_checkins fc
            JOIN shipments s
                ON s.shipment_id = fc.shipment_id
            JOIN vehicles v
                ON v.vehicle_id = s.vehicle_id
            JOIN docks d
                ON d.facility_id = fc.facility_id
            WHERE fc.queue_state IN (
                'WAITING_EARLY',
                'WAITING_LATE',
                'WAITING_DOCK_UNAVAILABLE'
            )
              AND fc.actual_dock_id IS NULL
              AND v.active_flag = 1
              AND d.dock_status = 'ACTIVE'
              AND s.load_weight_kg <= v.capacity_kg
              AND s.load_weight_kg <= d.max_vehicle_weight_kg
              AND (
                  s.required_dock_type = 'ANY'
                  OR s.required_dock_type = d.dock_type
              )
              AND (
                  s.temperature_control_required = 0
                  OR (
                      d.supports_refrigerated = 1
                      AND v.refrigeration_capable = 1
                  )
              )
              AND NOT EXISTS (
                  SELECT 1
                  FROM facility_checkins occupied
                  WHERE occupied.actual_dock_id = d.dock_id
                    AND occupied.queue_state IN (
                        'CALLED_TO_DOCK',
                        'IN_DOCK'
                    )
              )
            ORDER BY fc.gate_in_ts, d.dock_code
            """
        ).fetchall()

        for row in rows:

            heavy_rule = connection.execute(
                """
                SELECT rule_value
                FROM facility_rules
                WHERE facility_id = ?
                  AND rule_type = 'HEAVY_DOCK_REQUIRED_KG'
                  AND active_flag = 1
                LIMIT 1
                """,
                (row["facility_id"],),
            ).fetchone()

            if (
                heavy_rule is not None
                and row["load_weight_kg"] > int(heavy_rule["rule_value"])
                and row["required_dock_type"] != "HEAVY"
            ):
                continue

            reefer_rule = connection.execute(
                """
                SELECT rule_value
                FROM facility_rules
                WHERE facility_id = ?
                  AND rule_type = 'REEFER_DOCK_REQUIRED'
                  AND active_flag = 1
                LIMIT 1
                """,
                (row["facility_id"],),
            ).fetchone()

            if (
                row["temperature_control_required"]
                and reefer_rule is not None
                and reefer_rule["rule_value"].upper() == "TRUE"
                and row["required_dock_type"] != "ANY"
                and row["required_dock_type"] != "REEFER"
            ):
                continue

            return {
                "shipment_id": row["shipment_id"],
                "dock_id": row["dock_id"],
                "facility_id": row["facility_id"],
            }

        pytest.skip("No compatible waiting shipment and dock found.")

    finally:
        connection.close()


def test_assign_dock_success(test_database):

    candidate = find_waiting_candidate(test_database)

    result = dock_repository.assign_dock_to_shipment(
        shipment_id=candidate["shipment_id"],
        dock_id=candidate["dock_id"],
    )

    assert result["shipment_id"] == candidate["shipment_id"]
    assert result["dock_id"] == candidate["dock_id"]
    assert result["queue_state"] == "CALLED_TO_DOCK"


def test_assign_dock_requires_shipment_id():

    with pytest.raises(ValueError, match="Shipment ID is required"):
        dock_repository.assign_dock_to_shipment(
            shipment_id="",
            dock_id="DOCK-JAI-D1",
        )


def test_assign_dock_requires_dock_id():

    with pytest.raises(ValueError, match="Dock ID is required"):
        dock_repository.assign_dock_to_shipment(
            shipment_id="SHP1003",
            dock_id="",
        )


def test_assign_dock_rejects_nonexistent_dock(test_database):

    candidate = find_waiting_candidate(test_database)

    with pytest.raises(ValueError, match="Dock does not exist"):

        dock_repository.assign_dock_to_shipment(
            shipment_id=candidate["shipment_id"],
            dock_id="DOCK-INVALID",
        )


def test_same_shipment_cannot_be_assigned_twice(test_database):

    candidate = find_waiting_candidate(test_database)

    dock_repository.assign_dock_to_shipment(
        shipment_id=candidate["shipment_id"],
        dock_id=candidate["dock_id"],
    )

    with pytest.raises(ValueError, match="not waiting"):

        dock_repository.assign_dock_to_shipment(
            shipment_id=candidate["shipment_id"],
            dock_id=candidate["dock_id"],
        )


def test_dock_in_requires_dock_assignment(test_database):

    candidate = find_waiting_candidate(test_database)

    with pytest.raises(ValueError, match="must be called"):

        dock_repository.record_dock_in(
            candidate["shipment_id"]
        )


def test_unloading_requires_dock_in(test_database):

    candidate = find_waiting_candidate(test_database)

    dock_repository.assign_dock_to_shipment(
        shipment_id=candidate["shipment_id"],
        dock_id=candidate["dock_id"],
    )

    with pytest.raises(ValueError, match="inside a dock"):

        dock_repository.start_unloading(
            candidate["shipment_id"]
        )


def test_complete_dock_lifecycle(test_database):

    candidate = find_waiting_candidate(test_database)
    shipment_id = candidate["shipment_id"]
    dock_id = candidate["dock_id"]

    # 1. Assign a dock.
    assignment = dock_repository.assign_dock_to_shipment(
        shipment_id=shipment_id,
        dock_id=dock_id,
    )

    assert assignment["queue_state"] == "CALLED_TO_DOCK"

    # 2. Record physical dock-in.
    dock_in = dock_repository.record_dock_in(shipment_id)

    assert dock_in["queue_state"] == "IN_DOCK"

    # 3. Start unloading.
    unloading_start = dock_repository.start_unloading(shipment_id)

    assert unloading_start["unload_start_ts"] is not None

    # 4. Complete unloading.
    unloading_end = dock_repository.complete_unloading(shipment_id)

    assert unloading_end["dock_released"] is False

    # 5. Record gate-out and release the dock.
    gate_out = dock_repository.record_gate_out(shipment_id)

    assert gate_out["queue_state"] == "COMPLETED"
    assert gate_out["shipment_status"] == "COMPLETED"
    assert gate_out["dock_released"] is True

    # Verify the persisted database state.
    connection = test_database()

    try:
        checkin = connection.execute(
            """
            SELECT queue_state, actual_dock_id,
                   dock_in_ts, unload_start_ts,
                   unload_end_ts, gate_out_ts
            FROM facility_checkins
            WHERE shipment_id = ?
            """,
            (shipment_id,),
        ).fetchone()

        shipment = connection.execute(
            """
            SELECT current_status
            FROM shipments
            WHERE shipment_id = ?
            """,
            (shipment_id,),
        ).fetchone()

        assert checkin["queue_state"] == "COMPLETED"
        assert checkin["actual_dock_id"] == dock_id
        assert checkin["dock_in_ts"] is not None
        assert checkin["unload_start_ts"] is not None
        assert checkin["unload_end_ts"] is not None
        assert checkin["gate_out_ts"] is not None
        assert shipment["current_status"] == "COMPLETED"

    finally:
        connection.close()


def test_gate_out_requires_unloading_completion(test_database):

    candidate = find_waiting_candidate(test_database)
    shipment_id = candidate["shipment_id"]

    dock_repository.assign_dock_to_shipment(
        shipment_id=shipment_id,
        dock_id=candidate["dock_id"],
    )

    dock_repository.record_dock_in(shipment_id)
    dock_repository.start_unloading(shipment_id)

    with pytest.raises(ValueError, match="must be completed"):

        dock_repository.record_gate_out(shipment_id)

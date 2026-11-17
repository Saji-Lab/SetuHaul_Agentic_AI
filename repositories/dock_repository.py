
import logging
import sqlite3
from datetime import datetime
from database.connection import get_connection


logger = logging.getLogger(__name__)

WAITING_STATES = {
    "WAITING_EARLY",
    "WAITING_LATE",
    "WAITING_DOCK_UNAVAILABLE",
}

RESERVED_DOCK_STATES = (
    "CALLED_TO_DOCK",
    "IN_DOCK",
)

BLOCKING_EVENT_TYPES = (
    "MAINTENANCE",
    "BREAKDOWN",
    "MANUAL_BLOCK",
)


def _now() -> str:
    return datetime.now().astimezone().isoformat()


def _get_facility_rule(connection, facility_id, rule_type):
    row = connection.execute(
        """
        SELECT rule_value
        FROM facility_rules
        WHERE facility_id = ?
          AND rule_type = ?
          AND active_flag = 1
        LIMIT 1
        """,
        (facility_id, rule_type),
    ).fetchone()

    return row["rule_value"] if row else None


def assign_dock_to_shipment(
    shipment_id: str,
    dock_id: str,
) -> dict:

    if not shipment_id or not shipment_id.strip():
        raise ValueError("Shipment ID is required.")

    if not dock_id or not dock_id.strip():
        raise ValueError("Dock ID is required.")

    shipment_id = shipment_id.strip()
    dock_id = dock_id.strip()

    connection = None

    try:
        connection = get_connection()
        connection.execute("BEGIN IMMEDIATE")

        checkin = connection.execute(
            """
            SELECT
                fc.checkin_id,
                fc.facility_id,
                fc.queue_state,
                fc.actual_dock_id,
                s.load_weight_kg,
                s.required_dock_type,
                s.temperature_control_required,
                s.vehicle_id,
                v.capacity_kg,
                v.refrigeration_capable,
                v.active_flag AS vehicle_active
            FROM facility_checkins fc
            JOIN shipments s
                ON s.shipment_id = fc.shipment_id
            JOIN vehicles v
                ON v.vehicle_id = s.vehicle_id
            WHERE fc.shipment_id = ?
            """,
            (shipment_id,),
        ).fetchone()

        if checkin is None:
            raise ValueError("Gate check-in is required before dock assignment.")

        if checkin["queue_state"] not in WAITING_STATES:
            raise ValueError("Shipment is not waiting for dock assignment.")

        if checkin["actual_dock_id"] is not None:
            raise ValueError("Shipment already has a dock assigned.")

        if checkin["vehicle_active"] != 1:
            raise ValueError("Assigned vehicle is inactive.")

        if checkin["load_weight_kg"] > checkin["capacity_kg"]:
            raise ValueError("Shipment exceeds vehicle carrying capacity.")

        dock = connection.execute(
            """
            SELECT
                dock_id,
                facility_id,
                dock_type,
                supports_refrigerated,
                max_vehicle_weight_kg,
                dock_status
            FROM docks
            WHERE dock_id = ?
            """,
            (dock_id,),
        ).fetchone()

        if dock is None:
            raise ValueError("Dock does not exist.")

        if dock["facility_id"] != checkin["facility_id"]:
            raise ValueError("Dock belongs to a different facility.")

        if dock["dock_status"] != "ACTIVE":
            raise ValueError("Dock is not active.")

        if checkin["load_weight_kg"] > dock["max_vehicle_weight_kg"]:
            raise ValueError("Shipment exceeds dock weight capacity.")

        required_type = checkin["required_dock_type"]

        if required_type != "ANY" and dock["dock_type"] != required_type:
            raise ValueError("Dock type is incompatible with shipment.")

        if checkin["temperature_control_required"]:
            if dock["supports_refrigerated"] != 1:
                raise ValueError("Shipment requires a refrigerated dock.")

            if checkin["refrigeration_capable"] != 1:
                raise ValueError("Assigned vehicle is not refrigeration capable.")

            reefer_rule = _get_facility_rule(
                connection,
                checkin["facility_id"],
                "REEFER_DOCK_REQUIRED",
            )

            if reefer_rule and reefer_rule.upper() == "TRUE":
                if dock["dock_type"] != "REEFER":
                    raise ValueError(
                        "Facility requires temperature-controlled loads "
                        "to use a REEFER dock."
                    )

        heavy_rule = _get_facility_rule(
            connection,
            checkin["facility_id"],
            "HEAVY_DOCK_REQUIRED_KG",
        )

        if heavy_rule is not None:
            heavy_threshold = int(heavy_rule)

            if (
                checkin["load_weight_kg"] > heavy_threshold
                and dock["dock_type"] != "HEAVY"
            ):
                raise ValueError(
                    "Facility requires this load to use a HEAVY dock."
                )

        occupied = connection.execute(
            """
            SELECT shipment_id
            FROM facility_checkins
            WHERE actual_dock_id = ?
              AND queue_state IN (?, ?)
            LIMIT 1
            """,
            (
                dock_id,
                *RESERVED_DOCK_STATES,
            ),
        ).fetchone()

        if occupied is not None:
            raise ValueError("Dock is already reserved or occupied.")

        current_time = _now()

        blocking_event = connection.execute(
            """
            SELECT dock_event_id, event_type, reason
            FROM dock_status_events
            WHERE dock_id = ?
              AND event_type IN (?, ?, ?)
              AND event_start_ts <= ?
              AND (
                  event_end_ts IS NULL
                  OR event_end_ts > ?
              )
            LIMIT 1
            """,
            (
                dock_id,
                *BLOCKING_EVENT_TYPES,
                current_time,
                current_time,
            ),
        ).fetchone()

        if blocking_event is not None:
            raise ValueError(
                f"Dock is unavailable due to "
                f"{blocking_event['event_type']}."
            )

        connection.execute(
            """
            UPDATE facility_checkins
            SET actual_dock_id = ?,
                queue_state = 'CALLED_TO_DOCK',
                updated_at = ?
            WHERE shipment_id = ?
              AND queue_state IN (?, ?, ?)
            """,
            (
                dock_id,
                current_time,
                shipment_id,
                *tuple(WAITING_STATES),
            ),
        )

        if connection.execute("SELECT changes()").fetchone()[0] != 1:
            raise ValueError("Dock assignment could not be completed.")

        connection.commit()

        logger.info(
            "Dock %s assigned to shipment %s.",
            dock_id,
            shipment_id,
        )

        return {
            "shipment_id": shipment_id,
            "dock_id": dock_id,
            "queue_state": "CALLED_TO_DOCK",
            "assigned_at": current_time,
        }

    except ValueError:
        if connection is not None:
            connection.rollback()
        raise

    except sqlite3.Error:
        if connection is not None:
            connection.rollback()
        logger.exception(
            "Database error assigning dock to shipment %s.",
            shipment_id,
        )
        raise

    except Exception:
        if connection is not None:
            connection.rollback()
        logger.exception(
            "Unexpected dock assignment error for shipment %s.",
            shipment_id,
        )
        raise

    finally:
        if connection is not None:
            connection.close()


def record_dock_in(shipment_id: str) -> dict:

    if not shipment_id or not shipment_id.strip():
        raise ValueError("Shipment ID is required.")

    shipment_id = shipment_id.strip()
    connection = None

    try:
        connection = get_connection()
        connection.execute("BEGIN IMMEDIATE")

        checkin = connection.execute(
            """
            SELECT queue_state, actual_dock_id
            FROM facility_checkins
            WHERE shipment_id = ?
            """,
            (shipment_id,),
        ).fetchone()

        if checkin is None:
            raise ValueError("Gate check-in record does not exist.")

        if checkin["queue_state"] != "CALLED_TO_DOCK":
            raise ValueError("Shipment must be called to a dock first.")

        if not checkin["actual_dock_id"]:
            raise ValueError("No dock is assigned to this shipment.")

        timestamp = _now()

        connection.execute(
            """
            UPDATE facility_checkins
            SET dock_in_ts = ?,
                queue_state = 'IN_DOCK',
                updated_at = ?
            WHERE shipment_id = ?
              AND queue_state = 'CALLED_TO_DOCK'
            """,
            (timestamp, timestamp, shipment_id),
        )

        connection.execute(
            """
            UPDATE shipments
            SET current_status = 'IN_DOCK',
                updated_at = ?
            WHERE shipment_id = ?
            """,
            (timestamp, shipment_id),
        )

        if connection.execute("SELECT changes()").fetchone()[0] != 1:
            raise ValueError("Dock-in could not be recorded.")

        connection.commit()

        return {
            "shipment_id": shipment_id,
            "dock_id": checkin["actual_dock_id"],
            "queue_state": "IN_DOCK",
            "dock_in_ts": timestamp,
        }

    except ValueError:
        if connection is not None:
            connection.rollback()
        raise

    except Exception:
        if connection is not None:
            connection.rollback()
        logger.exception("Unable to record dock-in for %s.", shipment_id)
        raise

    finally:
        if connection is not None:
            connection.close()


def start_unloading(shipment_id: str) -> dict:

    if not shipment_id or not shipment_id.strip():
        raise ValueError("Shipment ID is required.")

    shipment_id = shipment_id.strip()
    connection = None

    try:
        connection = get_connection()
        connection.execute("BEGIN IMMEDIATE")

        checkin = connection.execute(
            """
            SELECT queue_state, dock_in_ts, unload_start_ts
            FROM facility_checkins
            WHERE shipment_id = ?
            """,
            (shipment_id,),
        ).fetchone()

        if checkin is None:
            raise ValueError("Gate check-in record does not exist.")

        if checkin["queue_state"] != "IN_DOCK":
            raise ValueError("Shipment must be inside a dock.")

        if not checkin["dock_in_ts"]:
            raise ValueError("Dock-in must be recorded before unloading.")

        if checkin["unload_start_ts"] is not None:
            raise ValueError("Unloading has already started.")

        timestamp = _now()

        connection.execute(
            """
            UPDATE facility_checkins
            SET unload_start_ts = ?,
                updated_at = ?
            WHERE shipment_id = ?
              AND queue_state = 'IN_DOCK'
              AND unload_start_ts IS NULL
            """,
            (timestamp, timestamp, shipment_id),
        )

        if connection.execute("SELECT changes()").fetchone()[0] != 1:
            raise ValueError("Unloading start could not be recorded.")

        connection.commit()

        return {
            "shipment_id": shipment_id,
            "unload_start_ts": timestamp,
            "queue_state": "IN_DOCK",
        }

    except ValueError:
        if connection is not None:
            connection.rollback()
        raise

    except Exception:
        if connection is not None:
            connection.rollback()
        logger.exception("Unable to start unloading for %s.", shipment_id)
        raise

    finally:
        if connection is not None:
            connection.close()


def complete_unloading(shipment_id: str) -> dict:

    if not shipment_id or not shipment_id.strip():
        raise ValueError("Shipment ID is required.")

    shipment_id = shipment_id.strip()
    connection = None

    try:
        connection = get_connection()
        connection.execute("BEGIN IMMEDIATE")

        checkin = connection.execute(
            """
            SELECT queue_state, unload_start_ts, unload_end_ts
            FROM facility_checkins
            WHERE shipment_id = ?
            """,
            (shipment_id,),
        ).fetchone()

        if checkin is None:
            raise ValueError("Gate check-in record does not exist.")

        if checkin["queue_state"] != "IN_DOCK":
            raise ValueError("Shipment is not inside a dock.")

        if not checkin["unload_start_ts"]:
            raise ValueError("Unloading has not started.")

        if checkin["unload_end_ts"] is not None:
            raise ValueError("Unloading has already been completed.")

        timestamp = _now()

        connection.execute(
            """
            UPDATE facility_checkins
            SET unload_end_ts = ?,
                updated_at = ?
            WHERE shipment_id = ?
              AND queue_state = 'IN_DOCK'
              AND unload_start_ts IS NOT NULL
              AND unload_end_ts IS NULL
            """,
            (timestamp, timestamp, shipment_id),
        )

        if connection.execute("SELECT changes()").fetchone()[0] != 1:
            raise ValueError("Unloading completion could not be recorded.")

        connection.commit()

        return {
            "shipment_id": shipment_id,
            "unload_end_ts": timestamp,
            "queue_state": "IN_DOCK",
            "dock_released": False,
        }

    except ValueError:
        if connection is not None:
            connection.rollback()
        raise

    except Exception:
        if connection is not None:
            connection.rollback()
        logger.exception("Unable to complete unloading for %s.", shipment_id)
        raise

    finally:
        if connection is not None:
            connection.close()


def record_gate_out(shipment_id: str) -> dict:

    if not shipment_id or not shipment_id.strip():
        raise ValueError("Shipment ID is required.")

    shipment_id = shipment_id.strip()
    connection = None

    try:
        connection = get_connection()
        connection.execute("BEGIN IMMEDIATE")

        checkin = connection.execute(
            """
            SELECT queue_state, unload_end_ts, actual_dock_id
            FROM facility_checkins
            WHERE shipment_id = ?
            """,
            (shipment_id,),
        ).fetchone()

        if checkin is None:
            raise ValueError("Gate check-in record does not exist.")

        if checkin["queue_state"] != "IN_DOCK":
            raise ValueError("Shipment is not inside a dock.")

        if not checkin["unload_end_ts"]:
            raise ValueError("Unloading must be completed before gate-out.")

        timestamp = _now()

        connection.execute(
            """
            UPDATE facility_checkins
            SET gate_out_ts = ?,
                queue_state = 'COMPLETED',
                updated_at = ?
            WHERE shipment_id = ?
              AND queue_state = 'IN_DOCK'
              AND unload_end_ts IS NOT NULL
            """,
            (timestamp, timestamp, shipment_id),
        )

        if connection.execute("SELECT changes()").fetchone()[0] != 1:
            raise ValueError("Gate-out could not be recorded.")

        connection.execute(
            """
            UPDATE shipments
            SET current_status = 'COMPLETED',
                updated_at = ?
            WHERE shipment_id = ?
            """,
            (timestamp, shipment_id),
        )

        connection.commit()

        logger.info(
            "Shipment %s exited facility. Dock %s released.",
            shipment_id,
            checkin["actual_dock_id"],
        )

        return {
            "shipment_id": shipment_id,
            "dock_id": checkin["actual_dock_id"],
            "queue_state": "COMPLETED",
            "shipment_status": "COMPLETED",
            "gate_out_ts": timestamp,
            "dock_released": True,
        }

    except ValueError:
        if connection is not None:
            connection.rollback()
        raise

    except Exception:
        if connection is not None:
            connection.rollback()
        logger.exception("Unable to record gate-out for %s.", shipment_id)
        raise

    finally:
        if connection is not None:
            connection.close()

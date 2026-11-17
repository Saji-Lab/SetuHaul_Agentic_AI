
import logging

from database.connection import get_connection

logger = logging.getLogger(__name__)


def _fetch_one(query: str, params: tuple = ()) -> dict | None:
    connection = None

    try:
        connection = get_connection()
        cursor = connection.cursor()
        cursor.execute(query, params)

        result = cursor.fetchone()

        return dict(result) if result else None

    except Exception:
        logger.exception("Operational data retrieval failed.")
        raise

    finally:
        if connection is not None:
            connection.close()


def _fetch_all(query: str, params: tuple = ()) -> list[dict]:
    connection = None

    try:
        connection = get_connection()
        cursor = connection.cursor()
        cursor.execute(query, params)

        results = cursor.fetchall()

        return [dict(row) for row in results]

    except Exception:
        logger.exception("Operational data retrieval failed.")
        raise

    finally:
        if connection is not None:
            connection.close()


def get_latest_eta(shipment_id: str) -> dict | None:

    if not shipment_id or not shipment_id.strip():
        raise ValueError("Shipment ID cannot be empty.")

    query = """
        SELECT *
        FROM v_latest_eta
        WHERE shipment_id = ?
    """

    return _fetch_one(query, (shipment_id.strip(),))


def get_current_appointment(shipment_id: str) -> dict | None:

    if not shipment_id or not shipment_id.strip():
        raise ValueError("Shipment ID cannot be empty.")

    query = """
        SELECT
            a.*,
            sl.slot_start_ts,
            sl.slot_end_ts,
            sl.facility_id,
            d.dock_code,
            d.dock_type
        FROM appointments a
        JOIN appointment_slots sl
            ON a.slot_id = sl.slot_id
        JOIN docks d
            ON sl.dock_id = d.dock_id
        WHERE a.shipment_id = ?
          AND a.is_current = 1
          AND a.appointment_status IN (
              'PENDING_CONFIRMATION',
              'CONFIRMED',
              'IN_PROGRESS'
          )
        ORDER BY a.updated_at DESC
        LIMIT 1
    """

    return _fetch_one(query, (shipment_id.strip(),))



def get_slots_by_facility(facility_id: str) -> list[dict]:
    if not facility_id or not facility_id.strip():
        raise ValueError("Facility ID cannot be empty.")

    query = """
        SELECT
            v.*,
            sl.dock_id,
            d.dock_status
        FROM v_slot_availability v
        JOIN appointment_slots sl
            ON sl.slot_id = v.slot_id
        JOIN docks d
            ON d.dock_id = sl.dock_id
        WHERE v.facility_id = ?
        ORDER BY v.slot_start_ts, v.dock_code
    """

    return _fetch_all(query, (facility_id.strip(),))

def get_dock_events_by_facility(facility_id: str) -> list[dict]:

    if not facility_id or not facility_id.strip():
        raise ValueError("Facility ID cannot be empty.")

    query = """
        SELECT
            e.*,
            d.dock_code,
            d.dock_type,
            d.facility_id
        FROM dock_status_events e
        JOIN docks d
            ON e.dock_id = d.dock_id
        WHERE d.facility_id = ?
        ORDER BY e.event_start_ts
    """

    return _fetch_all(query, (facility_id.strip(),))


def get_checkin_by_shipment(shipment_id: str) -> dict | None:

    if not shipment_id or not shipment_id.strip():
        raise ValueError("Shipment ID cannot be empty.")

    query = """
        SELECT *
        FROM facility_checkins
        WHERE shipment_id = ?
    """

    return _fetch_one(query, (shipment_id.strip(),))


def get_facility_queue(facility_id: str) -> list[dict]:

    if not facility_id or not facility_id.strip():
        raise ValueError("Facility ID cannot be empty.")

    query = """
        SELECT *
        FROM v_current_facility_queue
        WHERE facility_id = ?
        ORDER BY queue_position
    """

    return _fetch_all(query, (facility_id.strip(),))


def get_inbound_operational_state(shipment_id: str) -> dict | None:

    if not shipment_id or not shipment_id.strip():
        raise ValueError("Shipment ID cannot be empty.")

    query = """
        SELECT *
        FROM v_inbound_operational_state
        WHERE shipment_id = ?
    """

    return _fetch_one(query, (shipment_id.strip(),))


def get_inbound_shipments_by_facility(
    facility_id: str
) -> list[dict]:

    if not facility_id or not facility_id.strip():
        raise ValueError("Facility ID cannot be empty.")

    query = """
        SELECT
            inbound.*,
            vehicle.capacity_kg,
            vehicle.refrigeration_capable,
            vehicle.active_flag,

            checkin.actual_dock_id,
            checkin.dock_in_ts,
            checkin.unload_start_ts,
            checkin.unload_end_ts,
            checkin.gate_out_ts

        FROM v_inbound_operational_state AS inbound

        JOIN vehicles AS vehicle
            ON vehicle.vehicle_id = inbound.vehicle_id

        LEFT JOIN facility_checkins AS checkin
            ON checkin.shipment_id = inbound.shipment_id

        WHERE inbound.destination_facility_id = ?

          AND inbound.current_status IN (
              'PLANNED',
              'ASSIGNED',
              'IN_TRANSIT',
              'AT_GATE',
              'WAITING',
              'IN_DOCK'
          )

          AND (
              vehicle.active_flag = 1
              OR inbound.current_status = 'IN_DOCK'
              OR inbound.queue_state IN (
                  'CALLED_TO_DOCK',
                  'IN_DOCK'
              )
          )

        ORDER BY inbound.effective_eta_ts ASC
    """

    return _fetch_all(query, (facility_id.strip(),))

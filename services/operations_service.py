
import logging


from repositories.operations_repository import (
    get_latest_eta,
    get_current_appointment,
    get_slots_by_facility,
    get_dock_events_by_facility,
    get_checkin_by_shipment,
    get_facility_queue,
    get_inbound_operational_state,
    get_inbound_shipments_by_facility,
    
)


logger = logging.getLogger(__name__)


def _execute_service(repository_function, identifier: str, data_name: str) -> dict:
    """
    Common handler for operational data retrieval.
    """

    try:
        data = repository_function(identifier)

        return {
            "success": True,
            "message": f"{data_name} retrieved successfully.",
            "data": data
        }

    except ValueError:
        raise

    except Exception:
        logger.exception(
            "Unable to retrieve %s for identifier %s.",
            data_name,
            identifier
        )

        return {
            "success": False,
            "message": f"Unable to retrieve {data_name}.",
            "data": None
        }


def fetch_latest_eta(shipment_id: str) -> dict:
    return _execute_service(
        get_latest_eta, shipment_id, "Latest ETA"
    )


def fetch_current_appointment(shipment_id: str) -> dict:
    return _execute_service(
        get_current_appointment, shipment_id, "Current appointment"
    )


def fetch_facility_slots(facility_id: str) -> dict:
    return _execute_service(
        get_slots_by_facility, facility_id, "Facility slots"
    )


def fetch_dock_events(facility_id: str) -> dict:
    return _execute_service(
        get_dock_events_by_facility, facility_id, "Dock events"
    )


def fetch_shipment_checkin(shipment_id: str) -> dict:
    return _execute_service(
        get_checkin_by_shipment, shipment_id, "Shipment check-in"
    )


def fetch_facility_queue(facility_id: str) -> dict:
    return _execute_service(
        get_facility_queue, facility_id, "Facility queue"
    )


def fetch_inbound_state(shipment_id: str) -> dict:
    return _execute_service(
        get_inbound_operational_state,
        shipment_id,
        "Inbound operational state"
    )

def fetch_inbound_shipments_by_facility(
    facility_id: str
) -> dict:

    return _execute_service(
        get_inbound_shipments_by_facility,
        facility_id,
        "inbound shipments"
    )


import logging

from repositories.master_data_repository import (
    get_vehicle_types,
    get_facilities,
    get_carriers,
    get_docks,
    get_drivers,
    get_vehicles,
    get_facility_contacts,
    get_facility_rules
)

logger = logging.getLogger(__name__)


def _fetch_master_data(repository_function, data_name: str) -> dict:
    """
    Common service handler for master-data retrieval.
    """

    try:
        records = repository_function()

        return {
            "success": True,
            "message": f"{data_name} retrieved successfully.",
            "data": records
        }

    except Exception:
        logger.exception(
            "Master data service failed: %s",
            data_name
        )

        return {
            "success": False,
            "message": f"Unable to retrieve {data_name}.",
            "data": None
        }


def fetch_vehicle_types() -> dict:
    return _fetch_master_data(get_vehicle_types, "Vehicle types")


def fetch_facilities() -> dict:
    return _fetch_master_data(get_facilities, "Facilities")


def fetch_carriers() -> dict:
    return _fetch_master_data(get_carriers, "Carriers")


def fetch_docks() -> dict:
    return _fetch_master_data(get_docks, "Docks")


def fetch_drivers() -> dict:
    return _fetch_master_data(get_drivers, "Drivers")


def fetch_vehicles() -> dict:
    return _fetch_master_data(get_vehicles, "Vehicles")


def fetch_facility_contacts() -> dict:
    return _fetch_master_data(
        get_facility_contacts,
        "Facility contacts"
    )


def fetch_facility_rules() -> dict:
    return _fetch_master_data(
        get_facility_rules,
        "Facility rules"
    )

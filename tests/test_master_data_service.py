
from services.master_data_service import (
    fetch_vehicle_types,
    fetch_facilities,
    fetch_carriers,
    fetch_docks,
    fetch_drivers,
    fetch_vehicles,
    fetch_facility_contacts,
    fetch_facility_rules
)


def test_all_master_data_services():

    services = {
        "Vehicle types": fetch_vehicle_types,
        "Facilities": fetch_facilities,
        "Carriers": fetch_carriers,
        "Docks": fetch_docks,
        "Drivers": fetch_drivers,
        "Vehicles": fetch_vehicles,
        "Facility contacts": fetch_facility_contacts,
        "Facility rules": fetch_facility_rules
    }

    for name, service in services.items():

        result = service()

        assert result["success"] is True
        assert result["data"] is not None
        assert isinstance(result["data"], list)
        assert len(result["data"]) > 0

        print(
            f"PASS: {name} - "
            f"{len(result['data'])} records"
        )


if __name__ == "__main__":
    test_all_master_data_services()

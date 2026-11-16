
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


def test_all_master_data():

    functions = {
        "Vehicle types": get_vehicle_types,
        "Facilities": get_facilities,
        "Carriers": get_carriers,
        "Docks": get_docks,
        "Drivers": get_drivers,
        "Vehicles": get_vehicles,
        "Facility contacts": get_facility_contacts,
        "Facility rules": get_facility_rules
    }

    for name, function in functions.items():

        records = function()

        assert isinstance(records, list)
        assert len(records) > 0

        print(f"PASS: {name} - {len(records)} records")


if __name__ == "__main__":
    test_all_master_data()

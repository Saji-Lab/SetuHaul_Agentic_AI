
from repositories.shipment_repository import get_shipment_by_id


def test_shipment_retrieval():

    print("\n--- SHIPMENT REPOSITORY TEST ---")

    # Test 1: Existing shipment
    shipment = get_shipment_by_id("SHP1017")

    if shipment:
        print("\nPASS: Shipment retrieved successfully.")

        for key, value in shipment.items():
            print(f"{key}: {value}")
    else:
        print("FAIL: Shipment SHP1017 not found.")

    # Test 2: Non-existing shipment
    missing_shipment = get_shipment_by_id("SHP9999")

    if missing_shipment is None:
        print("\nPASS: Invalid shipment ID handled correctly.")
    else:
        print("\nFAIL: Unexpected shipment returned.")

    # Test 3: Empty shipment ID
    try:
        get_shipment_by_id("")
    except ValueError:
        print("\nPASS: Empty shipment ID rejected.")


if __name__ == "__main__":
    test_shipment_retrieval()

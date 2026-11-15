
from services.shipment_service import fetch_shipment_details


def test_shipment_service():

    print("\n--- SHIPMENT SERVICE TEST ---")

    # Test 1: Valid shipment
    result = fetch_shipment_details("SHP1017")

    assert result["success"] is True
    assert result["data"]["shipment_id"] == "SHP1017"

    print("PASS: Valid shipment retrieved.")

    # Test 2: Invalid shipment
    result = fetch_shipment_details("SHP9999")

    assert result["success"] is False
    assert result["data"] is None

    print("PASS: Missing shipment handled.")

    # Test 3: Empty shipment ID
    result = fetch_shipment_details("")

    assert result["success"] is False

    print("PASS: Empty shipment ID handled.")


if __name__ == "__main__":
    test_shipment_service()


import sqlite3
import pytest

from database.connection import DB_PATH
from repositories import exception_repository


@pytest.fixture
def test_database(tmp_path, monkeypatch):

    test_db_path = tmp_path / "test_setuhaul.db"

    # Copy the original database into an isolated test database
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
        exception_repository,
        "get_connection",
        get_test_connection,
    )

    return test_db_path


def test_record_driver_exception(test_database):

    result = exception_repository.record_driver_exception(
        driver_id="DRV006",
        thread_id="THR001",
        shipment_id="SHP1006",
        exception_type="BREAKDOWN",
        description="Truck breakdown near Jaipur.",
        reported_at="2026-08-04T10:00:00+05:30",
        declared_eta_ts="2026-08-04T12:00:00+05:30",
        reported_delay_min=60,
        severity_code="HIGH",
        exception_status="OPEN",
        dedupe_key="TEST-EXCEPTION-001",
    )

    assert result["duplicate"] is False
    assert result["data"]["driver_id"] == "DRV006"
    assert result["data"]["shipment_id"] == "SHP1006"
    assert result["data"]["exception_type"] == "BREAKDOWN"


def test_duplicate_exception_is_not_created(test_database):

    first = exception_repository.record_driver_exception(
        driver_id="DRV006",
        thread_id="THR001",
        shipment_id="SHP1006",
        exception_type="TRAFFIC",
        description="Traffic delay.",
        reported_at="2026-08-04T10:00:00+05:30",
        dedupe_key="TEST-DUPLICATE-001",
    )

    second = exception_repository.record_driver_exception(
        driver_id="DRV006",
        thread_id="THR001",
        shipment_id="SHP1006",
        exception_type="TRAFFIC",
        description="Traffic delay.",
        reported_at="2026-08-04T10:00:00+05:30",
        dedupe_key="TEST-DUPLICATE-001",
    )

    assert first["duplicate"] is False
    assert second["duplicate"] is True
    assert second["data"]["exception_id"] == first["data"]["exception_id"]


def test_invalid_driver_rejected(test_database):

    with pytest.raises(ValueError, match="Driver does not exist"):
        exception_repository.record_driver_exception(
            driver_id="DRV999",
            thread_id="THR001",
            shipment_id="SHP1006",
            exception_type="BREAKDOWN",
            description="Truck breakdown.",
        )


def test_thread_driver_mismatch_rejected(test_database):

    with pytest.raises(ValueError, match="does not belong"):
        exception_repository.record_driver_exception(
            driver_id="DRV006",
            thread_id="THR002",
            shipment_id="SHP1012",
            exception_type="BREAKDOWN",
            description="Truck breakdown.",
        )


def test_shipment_driver_mismatch_rejected(test_database):

    connection = sqlite3.connect(test_database)
    connection.execute("PRAGMA foreign_keys = ON")

    # Associate DRV006's conversation with a shipment
    # assigned to another driver.
    connection.execute(
        """
        UPDATE chat_threads
        SET shipment_id = 'SHP1012'
        WHERE thread_id = 'THR001'
        """
    )

    connection.commit()
    connection.close()

    with pytest.raises(ValueError, match="not assigned"):
        exception_repository.record_driver_exception(
            driver_id="DRV006",
            thread_id="THR001",
            shipment_id="SHP1012",
            exception_type="BREAKDOWN",
            description="Truck breakdown.",
        )


def test_invalid_exception_type_rejected(test_database):

    with pytest.raises(ValueError, match="Invalid exception type"):
        exception_repository.record_driver_exception(
            driver_id="DRV006",
            thread_id="THR001",
            shipment_id="SHP1006",
            exception_type="ACCIDENT",
            description="Truck accident.",
        )


def test_invalid_timestamp_rejected(test_database):

    with pytest.raises(ValueError, match="valid ISO-8601"):
        exception_repository.record_driver_exception(
            driver_id="DRV006",
            thread_id="THR001",
            shipment_id="SHP1006",
            exception_type="BREAKDOWN",
            description="Truck breakdown.",
            reported_at="not-a-date",
        )


def test_get_exception_by_id(test_database):

    created = exception_repository.record_driver_exception(
        driver_id="DRV006",
        thread_id="THR001",
        shipment_id="SHP1006",
        exception_type="TRAFFIC",
        description="Traffic delay.",
        dedupe_key="TEST-GET-001",
    )

    exception_id = created["data"]["exception_id"]

    result = exception_repository.get_exception_by_id(exception_id)

    assert result is not None
    assert result["exception_id"] == exception_id


def test_get_exceptions_by_shipment(test_database):

    exception_repository.record_driver_exception(
        driver_id="DRV006",
        thread_id="THR001",
        shipment_id="SHP1006",
        exception_type="TRAFFIC",
        description="Traffic delay.",
        dedupe_key="TEST-HISTORY-001",
    )

    results = exception_repository.get_exceptions_by_shipment("SHP1006")

    assert len(results) >= 1
    assert all(
        item["shipment_id"] == "SHP1006"
        for item in results
    )

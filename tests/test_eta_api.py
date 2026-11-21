import sqlite3
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app import app
from database import connection as db_connection


@pytest.fixture
def client(tmp_path, monkeypatch):
    """Provide an API client backed by an isolated SQLite database."""

    source_db = (
        Path(__file__).resolve().parents[1]
        / "database"
        / "setuhaul_freight_operations.db"
    )

    test_db = tmp_path / "eta_api_test.db"

    # Copy the seeded database into pytest's temporary directory.
    source_connection = sqlite3.connect(source_db)
    test_connection = sqlite3.connect(test_db)

    try:
        source_connection.backup(test_connection)
    finally:
        source_connection.close()
        test_connection.close()

    # Redirect repository connections to the test database.
    monkeypatch.setattr(db_connection, "DB_PATH", test_db)

    with TestClient(app) as test_client:
        yield test_client


def test_eta_api_rejects_missing_driver_id(client):
    response = client.post(
        "/shipments/SHP1001/eta",
        json={
            "source_type": "DRIVER_DECLARED",
            "declared_eta_ts": "2026-11-22T10:00:00+05:30",
        },
    )

    assert response.status_code == 422


def test_eta_api_rejects_missing_timezone(client):
    response = client.post(
        "/shipments/SHP1001/eta",
        json={
            "source_type": "WAREHOUSE_ESTIMATE",
            "declared_eta_ts": "2026-11-22T10:00:00",
        },
    )

    assert response.status_code == 422


def test_eta_api_returns_404_for_unknown_shipment(client):
    response = client.post(
        "/shipments/UNKNOWN-SHIPMENT-999/eta",
        json={
            "source_type": "WAREHOUSE_ESTIMATE",
            "declared_eta_ts": "2026-11-22T10:00:00+05:30",
        },
    )

    assert response.status_code == 404


def test_eta_api_creates_update_successfully(client):
    response = client.post(
        "/shipments/SHP1001/eta",
        json={
            "source_type": "OPERATIONS_OVERRIDE",
            "declared_eta_ts": "2026-11-22T10:00:00+05:30",
            "confidence_code": "HIGH",
            "delay_reason_code": "TRAFFIC",
            "note": "Automated API integration test.",
        },
    )

    assert response.status_code == 201

    response_data = response.json()

    assert response_data["success"] is True
    assert response_data["data"]["shipment_id"] == "SHP1001"
    assert response_data["data"]["eta_update_id"]


def test_eta_api_retrieves_created_update(client):
    create_response = client.post(
        "/shipments/SHP1001/eta",
        json={
            "source_type": "OPERATIONS_OVERRIDE",
            "declared_eta_ts": "2026-11-22T11:00:00+05:30",
            "confidence_code": "HIGH",
            "note": "Testing ETA history retrieval.",
        },
    )

    assert create_response.status_code == 201

    created_id = create_response.json()["data"]["eta_update_id"]

    history_response = client.get(
        "/shipments/SHP1001/eta-history"
    )

    assert history_response.status_code == 200

    history = history_response.json()["data"]

    assert any(
        item["eta_update_id"] == created_id
        for item in history
    )

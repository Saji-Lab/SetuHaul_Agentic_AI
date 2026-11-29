
from dataclasses import dataclass
from datetime import datetime
from typing import Literal

from langchain.tools import ToolRuntime, tool

from repositories.chat_repository import (
    get_authorized_conversation_context,
)
from services.shipment_service import fetch_shipment_details
from services.exception_service import submit_driver_exception


@dataclass
class DriverAgentContext:
    """Trusted context injected by the authenticated FastAPI backend."""

    driver_id: str
    thread_id: str


def _get_authorized_context(
    runtime: ToolRuntime[DriverAgentContext],
) -> dict:
    """Resolve and revalidate trusted conversation context."""

    context = runtime.context

    if (
        not context
        or not context.driver_id
        or not context.thread_id
    ):
        raise ValueError(
            "Authenticated conversation context is missing."
        )

    return get_authorized_conversation_context(
        driver_id=context.driver_id,
        thread_id=context.thread_id,
    )


def _validate_driver_declared_eta(
    declared_eta_ts: str | None,
    latest_driver_message: str,
) -> str | None:
    """
    Accept an ETA only when the exact timezone-aware timestamp
    appears in the latest persisted driver message.
    """

    if declared_eta_ts is None:
        return None

    if not isinstance(declared_eta_ts, str):
        raise ValueError(
            "ETA must be a valid ISO-8601 timestamp."
        )

    declared_eta_ts = declared_eta_ts.strip()

    if not declared_eta_ts:
        raise ValueError("ETA cannot be blank.")

    try:
        eta_datetime = datetime.fromisoformat(
            declared_eta_ts
        )
    except ValueError as exc:
        raise ValueError(
            "ETA must be a valid ISO-8601 timestamp."
        ) from exc

    if (
        eta_datetime.tzinfo is None
        or eta_datetime.utcoffset() is None
    ):
        raise ValueError(
            "ETA must include a timezone."
        )

    if (
        not latest_driver_message
        or declared_eta_ts not in latest_driver_message
    ):
        raise ValueError(
            "ETA must be explicitly stated in the driver's latest message."
        )

    return eta_datetime.isoformat()


@tool
def get_shipment_context(
    runtime: ToolRuntime[DriverAgentContext],
) -> dict:
    """Retrieve operational details for the shipment in the authenticated conversation."""

    authorized = _get_authorized_context(runtime)

    result = fetch_shipment_details(
        authorized["shipment_id"]
    )

    if not result.get("success"):
        return {
            "success": False,
            "message": result.get(
                "message",
                "Shipment details unavailable.",
            ),
        }

    return {
        "success": True,
        "shipment": result.get("data"),
    }


@tool
def record_driver_exception(
    exception_type: Literal[
        "TRAFFIC",
        "BREAKDOWN",
        "WEATHER",
        "DELAY",
        "EARLY_ARRIVAL",
        "DOCK_UNAVAILABLE",
        "UNKNOWN",
    ],
    description: str,
    runtime: ToolRuntime[DriverAgentContext],
    declared_eta_ts: str | None = None,
) -> dict:
    """
    Record a driver-reported shipment exception.

    ETA is accepted only when the exact timezone-aware timestamp
    appears in the driver's latest persisted message.

    Severity is assigned by the backend and cannot be selected
    by the LLM.
    """

    authorized = _get_authorized_context(runtime)

    if not isinstance(description, str) or not description.strip():
        raise ValueError(
            "Exception description is required."
        )

    description = description.strip()

    if len(description) > 2000:
        raise ValueError(
            "Exception description cannot exceed 2000 characters."
        )

    validated_eta = _validate_driver_declared_eta(
        declared_eta_ts=declared_eta_ts,
        latest_driver_message=authorized["latest_driver_message"],
    )

    result = submit_driver_exception(
        driver_id=authorized["driver_id"],
        thread_id=authorized["thread_id"],
        shipment_id=authorized["shipment_id"],
        exception_type=exception_type,
        description=description,
        declared_eta_ts=validated_eta,
        severity_code="MEDIUM",
    )

    return result


def get_driver_exception_tools():
    """Return the tools exposed to the Driver Exception Agent."""

    return [
        get_shipment_context,
        record_driver_exception,
    ]

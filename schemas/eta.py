
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, ConfigDict


class ETAUpdate(BaseModel):

    model_config = ConfigDict(
        str_strip_whitespace=True,
        extra="forbid"
    )

    # Identifiers
    eta_update_id: str = Field(min_length=1)
    shipment_id: str = Field(min_length=1)

    # Source information
    source_type: Literal[
        "ORIGINAL_PLAN",
        "DRIVER_DECLARED",
        "OPERATIONS_OVERRIDE",
        "WAREHOUSE_ESTIMATE"
    ]

    reported_by_driver_id: str | None = None

    # ETA information
    declared_eta_ts: datetime

    confidence_code: Literal[
        "LOW", "MEDIUM", "HIGH"
    ] = "MEDIUM"

    delay_reason_code: Literal[
        "TRAFFIC",
        "BREAKDOWN",
        "WEATHER",
        "LATE_DEPARTURE",
        "LOADING_DELAY",
        "ROUTE_ISSUE",
        "OTHER"
    ] | None = None

    note: str | None = None

    created_at: datetime

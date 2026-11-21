
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, ConfigDict

from pydantic import (
    BaseModel,
    Field,
    ConfigDict,
    field_validator,
    model_validator
)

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
class ETAUpdateRequest(BaseModel):
    model_config = ConfigDict(
        str_strip_whitespace=True,
        extra="forbid"
    )

    source_type: Literal[
        "ORIGINAL_PLAN",
        "DRIVER_DECLARED",
        "OPERATIONS_OVERRIDE",
        "WAREHOUSE_ESTIMATE"
    ]

    reported_by_driver_id: str | None = None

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

    @field_validator("declared_eta_ts")
    @classmethod
    def validate_timezone(cls, value: datetime) -> datetime:
        if value.utcoffset() is None:
            raise ValueError("ETA timestamp must include a timezone.")
        return value

    @field_validator("reported_by_driver_id")
    @classmethod
    def validate_driver_id(cls, value: str | None) -> str | None:
        if value is not None and not value.strip():
            raise ValueError("Driver ID cannot be blank.")
        return value
    
    @model_validator(mode="after")
    def validate_driver_declaration(self):
        if (
            self.source_type == "DRIVER_DECLARED"
            and not self.reported_by_driver_id
        ):
            raise ValueError(
                "Driver ID is required for driver-declared ETA updates."
            )
        return self
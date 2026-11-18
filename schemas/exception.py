
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, ConfigDict, field_validator, model_validator


class ExceptionRequest(BaseModel):

    model_config = ConfigDict(
        str_strip_whitespace=True,
        extra="forbid"
    )

    # Identifiers
    driver_id: str = Field(min_length=1)
    thread_id: str = Field(min_length=1)
    shipment_id: str | None = Field(default=None, min_length=1)

    # Exception details
    exception_type: Literal[
        "DELAY",
        "BREAKDOWN",
        "TRAFFIC",
        "WEATHER",
        "EARLY_ARRIVAL",
        "DOCK_UNAVAILABLE",
        "UNKNOWN"
    ]

    description: str = Field(min_length=1)

    # Reported delay
    reported_delay_min: int | None = Field(
        default=None,
        ge=0,
        strict=True
    )

    # Timestamps
    reported_at: datetime | None = None
    declared_eta_ts: datetime | None = None
    earliest_acceptable_ts: datetime | None = None
    latest_acceptable_ts: datetime | None = None

    # Classification
    severity_code: Literal[
        "LOW",
        "MEDIUM",
        "HIGH",
        "CRITICAL"
    ] = "MEDIUM"

    exception_status: Literal[
        "OPEN",
        "NEEDS_INFORMATION",
        "SLOT_OPTIONS_SHARED",
        "WAITING_CONFIRMATION",
        "RESOLVED",
        "ESCALATED",
        "DUPLICATE",
        "CANCELLED"
    ] = "OPEN"

    # Duplicate prevention
    dedupe_key: str | None = None

    @field_validator(
        "reported_at",
        "declared_eta_ts",
        "earliest_acceptable_ts",
        "latest_acceptable_ts"
    )
    @classmethod
    def validate_timezone(cls, value):
        if value is not None and value.utcoffset() is None:
            raise ValueError(
                "Timestamp must include a timezone."
            )
        return value

    @model_validator(mode="after")
    def validate_acceptable_time_range(self):

        earliest = self.earliest_acceptable_ts
        latest = self.latest_acceptable_ts

        if earliest is not None and latest is not None:

            if earliest.utcoffset() != latest.utcoffset():
                raise ValueError(
                    "Acceptable time range must use matching timezones."
                )

            if latest < earliest:
                raise ValueError(
                    "Latest acceptable time cannot be before earliest time."
                )

        return self

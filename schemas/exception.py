from datetime import datetime
from typing import Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    field_validator,
    model_validator,
)


class ExceptionRequest(BaseModel):

    model_config = ConfigDict(
        str_strip_whitespace=True,
        extra="forbid",
    )

    # Driver identity is derived from authenticated identity.
    # Exception status is assigned by the backend as OPEN.

    thread_id: str = Field(min_length=1)
    shipment_id: str | None = Field(default=None, min_length=1)

    exception_type: Literal[
        "DELAY",
        "BREAKDOWN",
        "TRAFFIC",
        "WEATHER",
        "EARLY_ARRIVAL",
        "DOCK_UNAVAILABLE",
        "UNKNOWN",
    ]

    description: str = Field(min_length=1)

    reported_delay_min: int | None = Field(
        default=None,
        ge=0,
        strict=True,
    )

    reported_at: datetime | None = None
    declared_eta_ts: datetime | None = None
    earliest_acceptable_ts: datetime | None = None
    latest_acceptable_ts: datetime | None = None

    severity_code: Literal[
        "LOW",
        "MEDIUM",
        "HIGH",
        "CRITICAL",
    ] = "MEDIUM"

    dedupe_key: str | None = None

    @field_validator(
        "reported_at",
        "declared_eta_ts",
        "earliest_acceptable_ts",
        "latest_acceptable_ts",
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

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, ConfigDict, model_validator

class Shipment(BaseModel):

    model_config = ConfigDict(
        str_strip_whitespace=True,
        extra="forbid"
    )

    # Identifiers
    shipment_id: str = Field(min_length=1)
    order_reference: str = Field(min_length=1)
    carrier_id: str = Field(min_length=1)
    driver_id: str = Field(min_length=1)
    vehicle_id: str = Field(min_length=1)
    destination_facility_id: str = Field(min_length=1)

    # Shipment details
    origin_name: str = Field(min_length=1)
    origin_city: str = Field(min_length=1)
    customer_name: str = Field(min_length=1)
    product_category: str = Field(min_length=1)

    # Numerical validations
    load_weight_kg: int = Field(
        gt=0,
        strict=True
    )

    pallet_count: int | None = Field(
        default=None,
        ge=0,
        strict=True
    )

    expected_unload_min: int = Field(
        gt=0,
        strict=True
    )

    # Operational requirements
    required_dock_type: Literal[
        "ANY",
        "STANDARD",
        "REEFER",
        "HEAVY"
    ]

    temperature_control_required: bool

    priority_code: Literal[
        "LOW",
        "NORMAL",
        "HIGH",
        "CRITICAL"
    ]

    current_status: Literal[
        "PLANNED",
        "ASSIGNED",
        "IN_TRANSIT",
        "AT_GATE",
        "WAITING",
        "IN_DOCK",
        "COMPLETED",
        "CANCELLED"
    ]

    # Timestamps
    planned_departure_ts: datetime
    actual_departure_ts: datetime | None = None
    original_eta_ts: datetime
    latest_eta_ts: datetime | None = None

    @model_validator(mode="after")
    def validate_shipment_rules(self):

        # Rule 1: Temperature-controlled shipment
        # must require a reefer-compatible dock.
        if (
            self.temperature_control_required
            and self.required_dock_type not in ("REEFER", "ANY")
        ):
            raise ValueError(
                "Temperature-controlled shipment requires "
                "a REEFER dock or compatible ANY dock."
            )

        # Rule 2: ETA cannot precede actual departure.
        if (
            self.actual_departure_ts is not None
            and self.original_eta_ts < self.actual_departure_ts
        ):
            raise ValueError(
                "Original ETA cannot be before actual departure."
            )

        if (
            self.actual_departure_ts is not None
            and self.latest_eta_ts is not None
            and self.latest_eta_ts < self.actual_departure_ts
        ):
            raise ValueError(
                "Latest ETA cannot be before actual departure."
            )

        return self
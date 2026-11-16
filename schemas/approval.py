
from typing import Literal

from pydantic import BaseModel, Field, ConfigDict


class ApprovalContext(BaseModel):

    model_config = ConfigDict(
        str_strip_whitespace=True,
        extra="forbid"
    )

    shipment_id: str = Field(min_length=1)

    # Application workflow values.
    # These are not database enum values.
    requested_action: Literal[
        "INFORMATION_ONLY",
        "CREATE_APPOINTMENT",
        "RESCHEDULE_APPOINTMENT",
        "CANCEL_APPOINTMENT"
    ]

    # Exact confidence values from eta_updates.confidence_code
    eta_confidence: Literal[
        "LOW",
        "MEDIUM",
        "HIGH"
    ] = "HIGH"

    # Exact values from appointments.appointment_status
    current_appointment_status: Literal[
        "PENDING_CONFIRMATION",
        "CONFIRMED",
        "IN_PROGRESS",
        "COMPLETED",
        "CANCELLED",
        "NO_SHOW",
        "REJECTED"
    ] | None = None

    displaces_existing_booking: bool = False
    requires_facility_override: bool = False
    operational_exception: bool = False
    hard_constraint_violation: bool = False


class ApprovalDecision(BaseModel):

    model_config = ConfigDict(extra="forbid")

    shipment_id: str = Field(min_length=1)

    # Application policy outcomes, not database statuses.
    decision: Literal[
        "NO_ACTION",
        "AUTO_ELIGIBLE",
        "APPROVAL_REQUIRED",
        "BLOCKED"
    ]

    reason: str = Field(min_length=1)

    approval_required: bool

    # Means permitted to proceed under policy,
    # not that a booking has already been created.
    execution_allowed: bool

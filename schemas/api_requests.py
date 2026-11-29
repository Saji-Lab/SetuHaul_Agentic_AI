
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from schemas.approval import ApprovalContext


class FleetRecommendationRequest(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True, extra="forbid")

    facility_id: str = Field(min_length=1)
    limit_per_shipment: int = Field(default=1, ge=1, le=10)
    planning_time: datetime | None = None

    @field_validator("planning_time")
    @classmethod
    def validate_planning_time_timezone(cls, value):
        if value is not None and value.utcoffset() is None:
            raise ValueError("Planning time must include a timezone.")
        return value


class AppointmentWorkflowRequest(BaseModel):
    model_config = ConfigDict(
        str_strip_whitespace=True,
        extra="forbid",
    )

    context: ApprovalContext
    proposed_slot_id: str | None = None
    risk_level: Literal[
        "LOW", "MEDIUM", "HIGH", "CRITICAL"
    ] = "LOW"

class ApprovalReviewRequest(BaseModel):
    model_config = ConfigDict(
        str_strip_whitespace=True,
        extra="forbid",
    )

    decision: Literal["APPROVED", "REJECTED"]
    review_comments: str | None = None

class ChatMessageRequest(BaseModel):
    model_config = ConfigDict(
        str_strip_whitespace=True,
        extra="forbid",
    )

    message_text: str = Field(
        min_length=1,
        max_length=4000,
    )

    external_message_id: str | None = Field(
        default=None,
        min_length=1,
        max_length=200,
    )
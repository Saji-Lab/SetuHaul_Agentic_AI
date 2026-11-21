
import logging

from fastapi import FastAPI, HTTPException, Response

from observability.logging_config import configure_logging

from repositories.shipment_repository import get_shipment_by_id

from schemas.api_requests import (
    FleetRecommendationRequest,
    AppointmentWorkflowRequest,
    ApprovalReviewRequest,
    BookingExecutionRequest,
)
from schemas.exception import ExceptionRequest

from scheduling.fleet_scheduler import recommend_fleet_slots

from services.exception_service import (
    submit_driver_exception,
    fetch_exception_details,
    fetch_shipment_exceptions,
)
from services.eta_service import (
    submit_eta_update,
    fetch_eta_history,
)
from services.operations_service import (
    fetch_latest_eta,
    fetch_current_appointment,
    fetch_facility_slots,
    fetch_dock_events,
    fetch_shipment_checkin,
    fetch_facility_queue,
    fetch_inbound_state,
    fetch_inbound_shipments_by_facility,
)
from services.master_data_service import (
    fetch_facilities,
    fetch_facility_rules,
)
from services.approval_service import (
    fetch_pending_approvals,
    fetch_approval_details,
    review_approval_request,
)
from services.booking_service import (
    execute_approved_booking,
    execute_approved_reschedule,
    execute_approved_cancellation,
)
from services.appointment_workflow_service import (
    process_appointment_request,
)
from schemas.eta import ETAUpdateRequest

# ---------------------------------------------------------
# Application setup
# ---------------------------------------------------------

configure_logging()
logger = logging.getLogger(__name__)

app = FastAPI(
    title="SetuHaul Logistics Agentic AI",
    description="Backend API for freight operations and agentic workflows",
    version="1.0.0",
)


# ---------------------------------------------------------
# Common response handling
# ---------------------------------------------------------

def require_service_success(result: dict, operation: str):
    """
    Convert a service-layer failure into an appropriate HTTP error.
    """

    if result.get("success"):
        return result

    message = result.get("message", f"{operation} failed.")

    if "not found" in message.lower():
        status_code = 404
    elif any(
        phrase in message.lower()
        for phrase in (
            "required",
            "invalid",
            "cannot",
            "must ",
            "already",
        )
    ):
        status_code = 400
    else:
        status_code = 500

    raise HTTPException(
        status_code=status_code,
        detail=message,
    )


def get_facility_record(facility_id: str) -> dict:
    """
    Retrieve a facility record from existing master data.
    """

    result = require_service_success(
        fetch_facilities(),
        "Facility retrieval",
    )

    facilities = result["data"] or []

    facility = next(
        (
            item for item in facilities
            if item.get("facility_id") == facility_id
        ),
        None,
    )

    if facility is None:
        raise HTTPException(
            status_code=404,
            detail=f"Facility {facility_id} not found.",
        )

    return facility


# ---------------------------------------------------------
# Health
# ---------------------------------------------------------

@app.get("/health", tags=["Health"])
def health_check():
    return {
        "status": "healthy",
        "application": "SetuHaul Logistics Agentic AI",
    }


# ---------------------------------------------------------
# Shipments
# ---------------------------------------------------------

@app.get("/shipments/{shipment_id}", tags=["Shipments"])
def get_shipment(shipment_id: str):
    try:
        shipment = get_shipment_by_id(shipment_id)

        if shipment is None:
            raise HTTPException(
                status_code=404,
                detail=f"Shipment {shipment_id} not found.",
            )

        return shipment

    except HTTPException:
        raise

    except ValueError as exc:
        raise HTTPException(
            status_code=400,
            detail=str(exc),
        ) from exc

    except Exception as exc:
        logger.exception(
            "API error retrieving shipment %s",
            shipment_id,
        )
        raise HTTPException(
            status_code=500,
            detail="Unable to retrieve shipment.",
        ) from exc


@app.get(
    "/shipments/{shipment_id}/exceptions",
    tags=["Shipments"],
)
def get_shipment_exceptions(shipment_id: str):
    result = fetch_shipment_exceptions(shipment_id)
    return require_service_success(result, "Shipment exceptions retrieval")


@app.get(
    "/shipments/{shipment_id}/eta-history",
    tags=["Shipments"],
)
def get_shipment_eta_history(shipment_id: str):
    result = fetch_eta_history(shipment_id)
    return require_service_success(result, "ETA history retrieval")

@app.post(
    "/shipments/{shipment_id}/eta",
    tags=["Shipments"],
    status_code=201,
)
def create_shipment_eta_update(
    shipment_id: str,
    request: ETAUpdateRequest,
):
    result = submit_eta_update(
        shipment_id=shipment_id,
        **request.model_dump(mode="json"),
    )

    if result.get("success"):
        return result

    message = result.get("message", "Unable to record ETA update.")
    message_lower = message.lower()

    if "does not exist" in message_lower or "not found" in message_lower:
        raise HTTPException(status_code=404, detail=message)

    if "unable to record" in message_lower:
        raise HTTPException(status_code=500, detail=message)

    raise HTTPException(status_code=400, detail=message)
# ---------------------------------------------------------
# Driver exceptions
# ---------------------------------------------------------

@app.post("/exceptions", tags=["Exceptions"])
def create_exception(
    request: ExceptionRequest,
    response: Response,
):
    try:
        result = submit_driver_exception(
            **request.model_dump(mode="json")
        )

        if result.get("duplicate"):
            response.status_code = 200

        elif result.get("partial_success"):
            response.status_code = 207

        elif result.get("success"):
            response.status_code = 201

        else:
            response.status_code = 400

        return result

    except Exception as exc:
        logger.exception("API error recording driver exception")

        raise HTTPException(
            status_code=500,
            detail="Unable to process driver exception.",
        ) from exc


@app.get(
    "/exceptions/{exception_id}",
    tags=["Exceptions"],
)
def get_exception(exception_id: str):
    result = fetch_exception_details(exception_id)
    return require_service_success(result, "Exception retrieval")


# ---------------------------------------------------------
# Operations dashboard
# ---------------------------------------------------------

@app.get(
    "/operations/facilities/{facility_id}",
    tags=["Operations"],
)
def get_facility_operations(facility_id: str):
    """
    Retrieve the operational view of a facility.
    """

    facility = get_facility_record(facility_id)

    shipments = require_service_success(
        fetch_inbound_shipments_by_facility(facility_id),
        "Inbound shipment retrieval",
    )

    slots = require_service_success(
        fetch_facility_slots(facility_id),
        "Facility slot retrieval",
    )

    dock_events = require_service_success(
        fetch_dock_events(facility_id),
        "Dock event retrieval",
    )

    queue = require_service_success(
        fetch_facility_queue(facility_id),
        "Facility queue retrieval",
    )

    return {
        "facility": facility,
        "inbound_shipments": shipments["data"],
        "slots": slots["data"],
        "dock_events": dock_events["data"],
        "queue": queue["data"],
    }


@app.get(
    "/operations/shipments/{shipment_id}",
    tags=["Operations"],
)
def get_shipment_operational_state(shipment_id: str):
    """
    Retrieve the latest operational state for one shipment.
    """

    return {
        "inbound_state": require_service_success(
            fetch_inbound_state(shipment_id),
            "Inbound state retrieval",
        ),
        "latest_eta": require_service_success(
            fetch_latest_eta(shipment_id),
            "Latest ETA retrieval",
        ),
        "current_appointment": require_service_success(
            fetch_current_appointment(shipment_id),
            "Appointment retrieval",
        ),
        "checkin": require_service_success(
            fetch_shipment_checkin(shipment_id),
            "Check-in retrieval",
        ),
    }


# ---------------------------------------------------------
# Fleet scheduling recommendations
# ---------------------------------------------------------

@app.post(
    "/scheduling/recommendations",
    tags=["Scheduling"],
)
def create_scheduling_recommendations(
    request: FleetRecommendationRequest,
):
    """
    Generate fleet-wide recommendations.

    This endpoint is read-only. It does not book appointments
    or execute dock assignments.
    """

    facility_id = request.facility_id

    facility = get_facility_record(facility_id)

    shipments = require_service_success(
        fetch_inbound_shipments_by_facility(facility_id),
        "Inbound shipment retrieval",
    )

    slots = require_service_success(
        fetch_facility_slots(facility_id),
        "Facility slot retrieval",
    )

    dock_events = require_service_success(
        fetch_dock_events(facility_id),
        "Dock event retrieval",
    )

    rules = require_service_success(
        fetch_facility_rules(),
        "Facility rules retrieval",
    )

    result = recommend_fleet_slots(
        facility_id=facility_id,
        inbound_shipments=shipments["data"],
        slots=slots["data"],
        facility=facility,
        facility_rules=[
            rule for rule in (rules["data"] or [])
            if rule.get("facility_id") == facility_id
        ],
        dock_events=dock_events["data"],
        limit_per_shipment=request.limit_per_shipment,
        planning_time=request.planning_time,
    )

    return result


# ---------------------------------------------------------
# Appointment workflow
# ---------------------------------------------------------

@app.post(
    "/appointments/requests",
    tags=["Appointments"],
)
def create_appointment_request(
    request: AppointmentWorkflowRequest,
):
    """
    Evaluate a proposed appointment using deterministic policy.
    """

    result = process_appointment_request(
        context=request.context,
        proposed_slot_id=request.proposed_slot_id,
        requested_by=request.requested_by,
        risk_level=request.risk_level,
    )

    if not result.get("success"):
        raise HTTPException(
            status_code=400,
            detail=result.get("message"),
        )

    return result


# ---------------------------------------------------------
# Approvals
# ---------------------------------------------------------

@app.get("/approvals", tags=["Approvals"])
def get_pending_approvals():
    result = fetch_pending_approvals()
    return require_service_success(result, "Pending approvals retrieval")


@app.get(
    "/approvals/{approval_request_id}",
    tags=["Approvals"],
)
def get_approval(approval_request_id: str):
    result = fetch_approval_details(approval_request_id)
    return require_service_success(result, "Approval retrieval")


@app.post(
    "/approvals/{approval_request_id}/review",
    tags=["Approvals"],
)
def review_approval(
    approval_request_id: str,
    request: ApprovalReviewRequest,
):
    result = review_approval_request(
        approval_request_id=approval_request_id,
        decision=request.decision,
        reviewed_by=request.reviewed_by,
        review_comments=request.review_comments,
        actor_role=request.actor_role,
    )

    return require_service_success(result, "Approval review")


@app.post(
    "/approvals/{approval_request_id}/execute",
    tags=["Approvals"],
)
def execute_approved_action(
    approval_request_id: str,
    request: BookingExecutionRequest,
):
    """
    Execute an action only after its approval has been granted.
    """

    approval_result = require_service_success(
        fetch_approval_details(approval_request_id),
        "Approval retrieval",
    )

    approval = approval_result["data"]

    if approval.get("approval_status") != "APPROVED":
        raise HTTPException(
            status_code=409,
            detail="Only approved requests can be executed.",
        )

    action = approval.get("requested_action")

    if action == "CREATE_APPOINTMENT":
        result = execute_approved_booking(
            approval_request_id=approval_request_id,
            performed_by=request.performed_by,
        )

    elif action == "RESCHEDULE_APPOINTMENT":
        result = execute_approved_reschedule(
            approval_request_id=approval_request_id,
            performed_by=request.performed_by,
        )

    elif action == "CANCEL_APPOINTMENT":
        result = execute_approved_cancellation(
            approval_request_id=approval_request_id,
            performed_by=request.performed_by,
        )

    else:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported approval action: {action}",
        )

    return require_service_success(result, "Approved action execution")

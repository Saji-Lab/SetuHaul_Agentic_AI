
import logging

from dotenv import load_dotenv

# Load backend environment variables before application imports.
load_dotenv()

from fastapi import Depends, FastAPI, HTTPException, Response

from observability.logging_config import configure_logging

from repositories.shipment_repository import get_shipment_by_id
from repositories.chat_repository import (
       get_active_shipments_for_driver,
    get_or_create_shipment_conversation,
    get_messages_for_conversation,
    save_chat_message,
    save_agent_chat_message,
)

from agents.driver_exception_agent import run_driver_exception_agent

from schemas.api_requests import (
    FleetRecommendationRequest,
    AppointmentWorkflowRequest,
    ApprovalReviewRequest,
    ChatMessageRequest,
    )
from schemas.exception import ExceptionRequest
from schemas.eta import ETAUpdateRequest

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

# ---------------------------------------------------------
# Authentication and authorization
# ---------------------------------------------------------

from security.dependencies import (
    require_shipment_access,
    require_exception_access,
    require_facility_access,
    require_approval_access,
    require_roles,
    authorize_facility_access,
    authorize_shipment_access,
)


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

    message = result.get(
        "message",
        f"{operation} failed.",
    )

    message_lower = message.lower()

    if "not found" in message_lower:
        status_code = 404

    elif any(
        phrase in message_lower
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
        detail=f"{operation}: {message}",
    )


# ---------------------------------------------------------
# Facility lookup
# ---------------------------------------------------------

def get_facility_record(facility_id: str) -> dict:
    """
    Retrieve a facility using its unique facility ID.
    """

    result = require_service_success(
        fetch_facilities(),
        "Facility retrieval",
    )

    facilities = result.get("data") or []

    facility = next(
        (
            item
            for item in facilities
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
# Public endpoint
# ---------------------------------------------------------

@app.get(
    "/health",
    tags=["Health"],
)
def health_check():
    return {
        "status": "healthy",
        "application": "SetuHaul Logistics Agentic AI",
    }


# ---------------------------------------------------------
# Driver Chat
# ---------------------------------------------------------

@app.get(
    "/driver/chat/shipments",
    tags=["Driver Chat"],
)
def get_driver_chat_shipments(
    current_user: dict = Depends(require_roles("DRIVER")),
):
    """List eligible shipments for the authenticated driver."""

    driver_id = current_user.get("driver_id")

    if not driver_id:
        raise HTTPException(
            status_code=403,
            detail="Authenticated driver has no driver mapping.",
        )

    try:
        shipments = get_active_shipments_for_driver(driver_id)

        return {
            "success": True,
            "count": len(shipments),
            "data": shipments,
        }

    except Exception as exc:
        logger.exception("Unable to retrieve driver chat shipments.")

        raise HTTPException(
            status_code=500,
            detail="Unable to retrieve eligible shipments.",
        ) from exc


@app.post(
    "/driver/chat/shipments/{shipment_id}/conversation",
    tags=["Driver Chat"],
)
def open_driver_chat_conversation(
    shipment_id: str,
    current_user: dict = Depends(require_roles("DRIVER")),
):
    """Retrieve or create a conversation for an eligible shipment."""

    driver_id = current_user.get("driver_id")

    if not driver_id:
        raise HTTPException(
            status_code=403,
            detail="Authenticated driver has no driver mapping.",
        )

    try:
        result = get_or_create_shipment_conversation(
            driver_id=driver_id,
            shipment_id=shipment_id,
        )

        return {
            "success": True,
            **result,
        }

    except ValueError as exc:
        message = str(exc)

        if "does not exist" in message:
            status_code = 404
        elif "not assigned" in message:
            status_code = 403
        elif "not eligible" in message:
            status_code = 409
        else:
            status_code = 400

        raise HTTPException(
            status_code=status_code,
            detail=message,
        ) from exc

    except Exception as exc:
        logger.exception("Unable to open driver chat conversation.")

        raise HTTPException(
            status_code=500,
            detail="Unable to open conversation.",
        ) from exc


@app.get(
    "/driver/chat/conversations/{thread_id}/messages",
    tags=["Driver Chat"],
)
def get_driver_chat_messages(
    thread_id: str,
    current_user: dict = Depends(require_roles("DRIVER")),
):
    """Retrieve messages for the authenticated driver's conversation."""

    driver_id = current_user.get("driver_id")

    if not driver_id:
        raise HTTPException(
            status_code=403,
            detail="Authenticated driver has no driver mapping.",
        )

    try:
        messages = get_messages_for_conversation(
            driver_id=driver_id,
            thread_id=thread_id,
        )

        return {
            "success": True,
            "count": len(messages),
            "data": messages,
        }

    except ValueError as exc:
        message = str(exc)

        if "does not exist" in message or "access is denied" in message:
            status_code = 404
        elif "no longer eligible" in message:
            status_code = 409
        elif "no longer active" in message:
            status_code = 409
        else:
            status_code = 400

        raise HTTPException(
            status_code=status_code,
            detail=message,
        ) from exc

    except Exception as exc:
        logger.exception("Unable to retrieve driver chat messages.")

        raise HTTPException(
            status_code=500,
            detail="Unable to retrieve conversation messages.",
        ) from exc

@app.post(
    "/driver/chat/conversations/{thread_id}/messages",
    tags=["Driver Chat"],
)
def send_driver_chat_message(
    thread_id: str,
    request: ChatMessageRequest,
    current_user: dict = Depends(require_roles("DRIVER")),
):
    """Persist a driver message and generate an AI response."""

    driver_id = current_user.get("driver_id")

    if not driver_id:
        raise HTTPException(
            status_code=403,
            detail="Authenticated driver has no driver mapping.",
        )

    try:
        # Save the driver's message first.
        driver_result = save_chat_message(
            driver_id=driver_id,
            thread_id=thread_id,
            message_text=request.message_text,
            external_message_id=request.external_message_id,
        )

        # A retried request must never execute agent tools a second time.
        if not driver_result.get("created"):
            history = get_messages_for_conversation(
                driver_id=driver_id,
                thread_id=thread_id,
            )
            existing_agent_reply = next(
                (
                    item for item in reversed(history)
                    if item.get("sender_type") == "AGENT"
                ),
                None,
            )
            return {
                "success": True,
                "duplicate": True,
                "driver_message": driver_result.get("message"),
                "agent_status": "already_processed" if existing_agent_reply else "not_reprocessed",
                "agent_message": existing_agent_reply,
            }

        # Fetch the shared shipment conversation history.
        history = get_messages_for_conversation(
            driver_id=driver_id,
            thread_id=thread_id,
        )

        try:
            # Identity and shipment are resolved from trusted backend context.
            agent_text = run_driver_exception_agent(
                driver_id=driver_id,
                thread_id=thread_id,
                history=history,
            )

            # Persist the AI response into the same shipment conversation.
            agent_result = save_agent_chat_message(
                driver_id=driver_id,
                thread_id=thread_id,
                message_text=agent_text,
            )

            return {
                "success": True,
                "duplicate": False,
                "driver_message": driver_result.get("message"),
                "agent_status": "completed",
                "agent_message": agent_result.get("message"),
            }

        except Exception:
            # The driver message remains saved even if inference fails.
            logger.exception(
                "Driver Exception Agent failed for conversation %s.",
                thread_id,
            )
            return {
                "success": True,
                "duplicate": False,
                "driver_message": driver_result.get("message"),
                "agent_status": "unavailable",
                "agent_message": None,
                "agent_error": (
                    "Your message was received, but the assistant could not "
                    "respond right now. Operations may need to review it."
                ),
            }

    except ValueError as exc:
        message = str(exc)

        if "access is denied" in message:
            status_code = 403
        elif "does not exist" in message:
            status_code = 404
        elif "no longer eligible" in message or "no longer active" in message:
            status_code = 409
        else:
            status_code = 400

        raise HTTPException(
            status_code=status_code,
            detail=message,
        ) from exc

    except HTTPException:
        raise

    except Exception as exc:
        logger.exception(
            "Unable to process driver message for conversation %s.",
            thread_id,
        )
        raise HTTPException(
            status_code=500,
            detail="Unable to process driver message.",
        ) from exc


# ---------------------------------------------------------
# Shipments
# ---------------------------------------------------------

@app.get(
    "/shipments/{shipment_id}",
    tags=["Shipments"],
)
def get_shipment(
    shipment_id: str,
    _current_user: dict = Depends(
        require_shipment_access("view")
    ),
):
    """
    Retrieve a shipment.

    Driver:
        Can view own shipment.

    Coordinator:
        Requires facility view permission.

    Admin:
        Can view all shipments.
    """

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
def get_shipment_exceptions(
    shipment_id: str,
    _current_user: dict = Depends(
        require_shipment_access("view")
    ),
):
    result = fetch_shipment_exceptions(shipment_id)

    return require_service_success(
        result,
        "Shipment exceptions retrieval",
    )


@app.get(
    "/shipments/{shipment_id}/eta-history",
    tags=["Shipments"],
)
def get_shipment_eta_history(
    shipment_id: str,
    _current_user: dict = Depends(
        require_shipment_access("view")
    ),
):
    result = fetch_eta_history(shipment_id)

    return require_service_success(
        result,
        "ETA history retrieval",
    )


@app.post(
    "/shipments/{shipment_id}/eta",
    tags=["Shipments"],
    status_code=201,
)
def create_shipment_eta_update(
    shipment_id: str,
    request: ETAUpdateRequest,
    current_user: dict = Depends(
        require_shipment_access("driver_action")
    ),
):
    """
    Record an ETA update.

    Driver:
        Can submit a driver-declared ETA for own shipment.

    Coordinator:
        Can submit operational ETA updates for assigned facilities.

    Admin:
        Can submit authorised operational ETA updates.
    """

    update_data = request.model_dump(mode="json")

    if current_user["app_role"] == "DRIVER":

        if request.source_type != "DRIVER_DECLARED":
            raise HTTPException(
                status_code=403,
                detail=(
                    "Drivers can only submit driver-declared ETAs."
                ),
            )

        # The driver identity comes from the authenticated user.
        update_data["reported_by_driver_id"] = (
            current_user["driver_id"]
        )

    else:

        if request.source_type == "DRIVER_DECLARED":
            raise HTTPException(
                status_code=403,
                detail=(
                    "Only the assigned driver can submit "
                    "a driver-declared ETA."
                ),
            )

        # Prevent operations users from impersonating drivers.
        update_data["reported_by_driver_id"] = None

    result = submit_eta_update(
        shipment_id=shipment_id,
        **update_data,
    )

    if result.get("success"):
        return result

    message = result.get(
        "message",
        "Unable to record ETA update.",
    )

    message_lower = message.lower()

    if (
        "does not exist" in message_lower
        or "not found" in message_lower
    ):
        raise HTTPException(
            status_code=404,
            detail=message,
        )

    if "unable to record" in message_lower:
        raise HTTPException(
            status_code=500,
            detail=message,
        )

    raise HTTPException(
        status_code=400,
        detail=message,
    )


# ---------------------------------------------------------
# Driver exceptions
#
# POST /exceptions is NOT YET protected.
# It is retained for the next security integration stage.
# ---------------------------------------------------------

@app.post(
    "/exceptions",
    tags=["Exceptions"],
)
def create_exception(
    request: ExceptionRequest,
    response: Response,
    current_user: dict = Depends(
        require_roles("DRIVER", "COORDINATOR", "ADMIN")
    ),
):
    """
    Record a driver exception using trusted application identity.

    DRIVER:
        Driver identity is derived from app_users.
        Optional shipment must belong to that driver.

    COORDINATOR:
        Shipment is mandatory.
        Requires management permission for its facility.
        Driver identity is derived from the shipment.

    ADMIN:
        Shipment is mandatory.
        Has system-wide access.
        Driver identity is derived from the shipment.

    Exception status is always OPEN at creation.
    """

    # 1. Resolve the trusted driver identity.
    if current_user["app_role"] == "DRIVER":

        driver_id = current_user.get("driver_id")

        if not driver_id:
            raise HTTPException(
                status_code=403,
                detail="Authenticated driver has no driver mapping.",
            )

        # If a shipment is supplied, verify ownership.
        if request.shipment_id:
            authorize_shipment_access(
                shipment_id=request.shipment_id,
                current_user=current_user,
                permission="driver_action",
            )

    else:
        # Operations users must associate the exception
        # with a shipment so facility permission can be checked.
        if not request.shipment_id:
            raise HTTPException(
                status_code=400,
                detail=(
                    "Shipment ID is required when an operations "
                    "user submits a driver exception."
                ),
            )

        shipment = authorize_shipment_access(
            shipment_id=request.shipment_id,
            current_user=current_user,
            permission="manage",
        )

        driver_id = shipment.get("driver_id")

        if not driver_id:
            raise HTTPException(
                status_code=409,
                detail="The shipment has no assigned driver.",
            )

    # 2. Build trusted service input.
    exception_data = request.model_dump(mode="json")

    exception_data["driver_id"] = driver_id

    # The backend controls the initial workflow status.
    exception_data["exception_status"] = "OPEN"

    # 3. Submit through the existing business service.
    try:
        result = submit_driver_exception(**exception_data)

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
        logger.exception(
            "API error recording driver exception."
        )

        raise HTTPException(
            status_code=500,
            detail="Unable to process driver exception.",
        ) from exc

@app.get(
    "/exceptions/{exception_id}",
    tags=["Exceptions"],
)
def get_exception(
    exception_id: str,
    _current_user: dict = Depends(
        require_exception_access()
    ),
):
    result = fetch_exception_details(exception_id)

    return require_service_success(
        result,
        "Exception retrieval",
    )


# ---------------------------------------------------------
# Operations dashboard
# ---------------------------------------------------------

@app.get(
    "/operations/facilities/{facility_id}",
    tags=["Operations"],
)
def get_facility_operations(
    facility_id: str,
    _current_user: dict = Depends(
        require_facility_access("view")
    ),
):
    """
    Retrieve the operational view of a facility.

    Coordinator:
        Requires facility view permission.

    Admin:
        Can view all facilities.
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
def get_shipment_operational_state(
    shipment_id: str,
    _current_user: dict = Depends(
        require_shipment_access("view")
    ),
):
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
    current_user: dict = Depends(
        require_roles("COORDINATOR", "ADMIN")
    ),
):
    """
    Generate fleet-wide recommendations.

    Coordinator:
        Requires facility management permission.

    Admin:
        Has system-wide facility management access.

    This endpoint is read-only. It does not book appointments
    or execute dock assignments.
    """

    facility_id = request.facility_id

    # Facility ID is in the request body.
    authorize_facility_access(
        facility_id=facility_id,
        current_user=current_user,
        permission="manage",
    )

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
            rule
            for rule in (rules["data"] or [])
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
    current_user: dict = Depends(
        require_roles("COORDINATOR", "ADMIN")
    ),
):
    """
    Evaluate a proposed appointment using deterministic policy.

    Coordinator:
        Requires management permission for the shipment's facility.

    Admin:
        Has system-wide access.

    Requester identity is derived from authenticated identity.
    """

    # Shipment ID is nested inside ApprovalContext.
    authorize_shipment_access(
        shipment_id=request.context.shipment_id,
        current_user=current_user,
        permission="manage",
    )

    result = process_appointment_request(
        context=request.context,
        proposed_slot_id=request.proposed_slot_id,
        requested_by=current_user["user_id"],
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
#
# These four endpoints are NOT YET fully protected.
# They will be secured in the next integration stage.
# ---------------------------------------------------------
# ---------------------------------------------------------
# Approvals
# ---------------------------------------------------------

@app.get(
    "/approvals",
    tags=["Approvals"],
)
def get_pending_approvals(
    current_user: dict = Depends(
        require_roles("COORDINATOR", "ADMIN")
    ),
):
    """
    Retrieve pending approvals.

    ADMIN:
        Can see all pending approvals.

    COORDINATOR:
        Can see approvals for facilities they can view.
    """

    result = fetch_pending_approvals()

    result = require_service_success(
        result,
        "Pending approvals retrieval",
    )

    # Admin has system-wide visibility.
    if current_user["app_role"] == "ADMIN":
        return result

    visible_approvals = []

    for approval in result.get("data") or []:
        try:
            authorize_shipment_access(
                shipment_id=approval["shipment_id"],
                current_user=current_user,
                permission="view",
            )

            visible_approvals.append(approval)

        except HTTPException as error:

            # An inaccessible or missing shipment should
            # not appear in this user's pending list.
            if error.status_code in {403, 404}:
                continue

            # Infrastructure failures must not be hidden.
            raise

    result["data"] = visible_approvals

    return result


@app.get(
    "/approvals/{approval_request_id}",
    tags=["Approvals"],
)
def get_approval(
    approval_request_id: str,
    _current_user: dict = Depends(
        require_approval_access("view")
    ),
):
    result = fetch_approval_details(approval_request_id)

    return require_service_success(
        result,
        "Approval retrieval",
    )


@app.post(
    "/approvals/{approval_request_id}/review",
    tags=["Approvals"],
)
def review_approval(
    approval_request_id: str,
    request: ApprovalReviewRequest,
    current_user: dict = Depends(
        require_approval_access("manage")
    ),
):
    """
    Review a pending approval.

    Reviewer identity and audit role come from
    the authenticated SetuHaul user.
    """

    app_role = current_user["app_role"]

    audit_role = (
        "OPERATIONS_MANAGER"
        if app_role == "COORDINATOR"
        else "ADMIN"
    )

    result = review_approval_request(
        approval_request_id=approval_request_id,
        decision=request.decision,
        reviewed_by=current_user["user_id"],
        review_comments=request.review_comments,
        actor_role=audit_role,
    )

    return require_service_success(
        result,
        "Approval review",
    )


@app.post(
    "/approvals/{approval_request_id}/execute",
    tags=["Approvals"],
)
def execute_approved_action(
    approval_request_id: str,
    current_user: dict = Depends(
        require_approval_access("manage")
    ),
):
    """
    Execute an approved action.

    Execution identity comes from the authenticated user.
    Only coordinators and admins with management permission
    can execute approval requests.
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

    # Never accept the execution actor from the request body.
    performed_by = current_user["user_id"]

    action = approval.get("requested_action")

    if action == "CREATE_APPOINTMENT":

        result = execute_approved_booking(
            approval_request_id=approval_request_id,
            performed_by=performed_by,
        )

    elif action == "RESCHEDULE_APPOINTMENT":

        result = execute_approved_reschedule(
            approval_request_id=approval_request_id,
            performed_by=performed_by,
        )

    elif action == "CANCEL_APPOINTMENT":

        result = execute_approved_cancellation(
            approval_request_id=approval_request_id,
            performed_by=performed_by,
        )

    else:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported approval action: {action}",
        )

    return require_service_success(
        result,
        "Approved action execution",
    )
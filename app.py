
import logging

from fastapi import FastAPI, HTTPException, Response

from observability.logging_config import configure_logging
from repositories.shipment_repository import get_shipment_by_id
from schemas.exception import ExceptionRequest
from services.exception_service import submit_driver_exception


# Initialise logging
configure_logging()

logger = logging.getLogger(__name__)


# Create FastAPI application
app = FastAPI(
    title="SetuHaul Logistics Agentic AI",
    description="Backend API for freight operations and agentic workflows",
    version="1.0.0",
)


# Health check endpoint
@app.get("/health", tags=["Health"])
def health_check():
    return {
        "status": "healthy",
        "application": "SetuHaul Logistics Agentic AI",
    }


# Retrieve shipment details
@app.get("/shipments/{shipment_id}", tags=["Shipments"])
def get_shipment(shipment_id: str):
    """
    Retrieve shipment details using its unique shipment ID.
    """
    try:
        shipment = get_shipment_by_id(shipment_id)

        if shipment is None:
            raise HTTPException(
                status_code=404,
                detail=f"Shipment {shipment_id} not found",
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
            "API error retrieving shipment: %s",
            shipment_id,
        )
        raise HTTPException(
            status_code=500,
            detail="Unable to retrieve shipment",
        ) from exc


# Submit driver exception
@app.post("/exceptions", tags=["Exceptions"])
def create_exception(
    request: ExceptionRequest,
    response: Response,
):
    """
    Record a driver exception and, when provided,
    update the shipment's declared ETA.
    """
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
            detail="Unable to process driver exception",
        ) from exc


import logging

from repositories.dock_repository import (
    assign_dock_to_shipment,
    record_dock_in,
    start_unloading,
    complete_unloading,
    record_gate_out,
)


logger = logging.getLogger(__name__)


def _execute_dock_action(
    repository_function,
    action_name: str,
    shipment_id: str,
    success_message: str,
    failure_message: str,
    **kwargs,
) -> dict:

    if not shipment_id or not shipment_id.strip():
        return {
            "success": False,
            "message": "Shipment ID is required.",
            "data": None,
        }

    try:
        result = repository_function(
            shipment_id=shipment_id.strip(),
            **kwargs,
        )

        logger.info(
            "%s completed for shipment %s.",
            action_name,
            shipment_id,
        )

        return {
            "success": True,
            "message": success_message,
            "data": result,
        }

    except ValueError as error:
        logger.warning(
            "%s rejected for shipment %s: %s",
            action_name,
            shipment_id,
            error,
        )

        return {
            "success": False,
            "message": str(error),
            "data": None,
        }

    except Exception:
        logger.exception(
            "Unexpected %s error for shipment %s.",
            action_name,
            shipment_id,
        )

        return {
            "success": False,
            "message": failure_message,
            "data": None,
        }


def execute_dock_assignment(
    shipment_id: str,
    dock_id: str,
) -> dict:

    if not dock_id or not dock_id.strip():
        return {
            "success": False,
            "message": "Dock ID is required.",
            "data": None,
        }

    return _execute_dock_action(
        repository_function=assign_dock_to_shipment,
        action_name="Dock assignment",
        shipment_id=shipment_id,
        success_message="Dock assigned successfully.",
        failure_message="Unable to assign dock. Please try again.",
        dock_id=dock_id.strip(),
    )


def execute_dock_in(shipment_id: str) -> dict:

    return _execute_dock_action(
        repository_function=record_dock_in,
        action_name="Dock-in",
        shipment_id=shipment_id,
        success_message="Truck dock-in recorded successfully.",
        failure_message="Unable to record dock-in. Please try again.",
    )


def execute_unloading_start(shipment_id: str) -> dict:

    return _execute_dock_action(
        repository_function=start_unloading,
        action_name="Unloading start",
        shipment_id=shipment_id,
        success_message="Unloading start recorded successfully.",
        failure_message="Unable to record unloading start. Please try again.",
    )


def execute_unloading_completion(shipment_id: str) -> dict:

    return _execute_dock_action(
        repository_function=complete_unloading,
        action_name="Unloading completion",
        shipment_id=shipment_id,
        success_message="Unloading completion recorded successfully.",
        failure_message="Unable to complete unloading. Please try again.",
    )


def execute_gate_out(shipment_id: str) -> dict:

    return _execute_dock_action(
        repository_function=record_gate_out,
        action_name="Gate-out",
        shipment_id=shipment_id,
        success_message="Gate-out recorded and dock released.",
        failure_message="Unable to record gate-out. Please try again.",
    )

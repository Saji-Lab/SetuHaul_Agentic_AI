import type { DockAssignedEvent } from "../events";
import type { DomainState } from "../state";
import { isOutcome, requireOpenShipment } from "./shipments";
import { accept, reject, withEntity, type HandlerOutcome } from "./result";

export function handleDockAssigned(state: DomainState, event: DockAssignedEvent): HandlerOutcome {
  const dock = state.docks[event.entityId];
  if (!dock) return reject("unknown-entity", `Dock ${event.entityId} does not exist.`);
  const { assignment, scheduledArrival } = event.payload;

  if (assignment === null) {
    if (dock.status !== "reserved") return reject("invalid-transition", `Dock ${dock.id} is ${dock.status}; only a reserved dock can be released.`);
    const next = { ...dock, status: "available" as const, assignment: null, scheduledArrival: null };
    return accept({ ...state, docks: withEntity(state.docks, dock.id, next) }, `Dock ${dock.id} released`);
  }

  if (dock.status !== "available") return reject("invalid-transition", `Dock ${dock.id} is ${dock.status} and cannot take a new assignment.`);
  const shipment = requireOpenShipment(state, assignment.shipmentId);
  if (isOutcome(shipment)) return shipment;
  const elsewhere = Object.values(state.docks).find((d) => d.id !== dock.id && d.assignment?.shipmentId === shipment.id);
  if (elsewhere) return reject("invalid-transition", `Shipment ${shipment.id} is already assigned to dock ${elsewhere.id}.`);
  const next = {
    ...dock,
    status: "reserved" as const,
    assignment,
    scheduledArrival: scheduledArrival ?? dock.scheduledArrival,
  };
  return accept({ ...state, docks: withEntity(state.docks, dock.id, next) }, `Dock ${dock.id} assigned to ${shipment.id}`);
}

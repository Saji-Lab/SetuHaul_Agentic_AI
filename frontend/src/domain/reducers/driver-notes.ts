import type { DriverActivityLoggedEvent, DriverExceptionReportedEvent } from "../events";
import type { DomainState } from "../state";
import { accept, reject, type HandlerOutcome } from "./result";

// Driver notes change no entity; the accepted event itself (kept on its activity entry) is the record.

export function handleDriverExceptionReported(state: DomainState, event: DriverExceptionReportedEvent): HandlerOutcome {
  const ex = event.payload.exception;
  if (!ex || typeof ex.id !== "string" || ex.shipmentId !== event.entityId) {
    return reject("invalid-payload", "A driver exception must carry a record for the event's shipment.");
  }
  if (!state.shipments[event.entityId]) return reject("unknown-entity", `Shipment ${event.entityId} does not exist.`);
  const duplicate = state.activity.some((a) => a.event.type === "driver.exception.reported" && a.event.payload.exception.id === ex.id);
  if (duplicate) return reject("invalid-transition", `Driver exception ${ex.id} was already reported.`);
  return accept(state, `Driver exception ${ex.id} reported on ${event.entityId}`);
}

export function handleDriverActivityLogged(state: DomainState, event: DriverActivityLoggedEvent): HandlerOutcome {
  if (typeof event.payload.message !== "string" || event.payload.message.trim() === "") {
    return reject("invalid-payload", "An activity note needs a message.");
  }
  if (!state.shipments[event.entityId]) return reject("unknown-entity", `Shipment ${event.entityId} does not exist.`);
  return accept(state, `Driver note on ${event.entityId}`);
}

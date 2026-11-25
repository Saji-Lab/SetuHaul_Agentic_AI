import type { ExceptionStatus } from "@/types/operations";
import type { ExceptionCreatedEvent, ExceptionUpdatedEvent } from "../events";
import type { DomainState } from "../state";
import { accept, reject, withEntity, type HandlerOutcome } from "./result";

const NEXT: Record<ExceptionStatus, readonly ExceptionStatus[]> = {
  open: ["investigating", "awaiting-approval", "resolved", "closed"],
  investigating: ["awaiting-approval", "resolved", "closed"],
  "awaiting-approval": ["investigating", "resolved", "closed"],
  resolved: ["investigating", "closed"],
  closed: [],
};

export function handleExceptionCreated(state: DomainState, event: ExceptionCreatedEvent): HandlerOutcome {
  const ex = event.payload.exception;
  if (!ex || ex.id !== event.entityId) return reject("invalid-payload", "Exception payload must carry the exception whose ID is the event's entityId.");
  if (state.exceptions[ex.id]) return reject("invalid-transition", `Exception ${ex.id} already exists.`);
  if (!state.shipments[ex.shipmentId]) return reject("unknown-entity", `Shipment ${ex.shipmentId} does not exist.`);
  if (ex.status !== "open") return reject("invalid-payload", "A new exception must start as open.");
  return accept({ ...state, exceptions: withEntity(state.exceptions, ex.id, ex) }, `Exception ${ex.id} created`);
}

export function handleExceptionUpdated(state: DomainState, event: ExceptionUpdatedEvent): HandlerOutcome {
  const current = state.exceptions[event.entityId];
  if (!current) return reject("unknown-entity", `Exception ${event.entityId} does not exist.`);
  const patch = event.payload;
  const keys = (["status", "severity", "owner", "approvalId"] as const).filter((k) => patch[k] !== undefined);
  if (keys.length === 0) return reject("invalid-payload", "An exception update must change at least one field.");
  if (current.status === "closed") return reject("entity-immutable", `Exception ${current.id} is closed and cannot be changed.`);
  if (patch.status !== undefined && !(NEXT[current.status] as readonly unknown[]).includes(patch.status)) {
    return reject("invalid-transition", `Exception ${current.id} cannot move from ${current.status} to ${String(patch.status)}.`);
  }
  const next = { ...current, ...Object.fromEntries(keys.map((k) => [k, patch[k]])) };
  return accept({ ...state, exceptions: withEntity(state.exceptions, current.id, next) }, `Exception ${current.id} updated`);
}

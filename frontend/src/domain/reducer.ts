// Pure domain reducer. No browser APIs, no storage, no clock, no mutation.
//
// `reduceDomainState(state, event)` validates the event and either applies it or explains why
// not. Per-domain logic lives in `./reducers/*`; this file only does the cross-cutting checks
// (duplicate IDs, causal linkage) and bookkeeping (processed IDs, activity log).
import type { DomainEvent, DomainEventType } from "./events";
import type { ActivityEntry, DomainState } from "./state";
import { handleAgentTaskCreated, handleAgentTaskUpdated } from "./reducers/agents";
import { handleAppointmentChanged } from "./reducers/appointments";
import { handleApprovalDecided } from "./reducers/approvals";
import { handleDockAssigned } from "./reducers/docks";
import { handleExceptionCreated, handleExceptionUpdated } from "./reducers/exceptions";
import { handleDriverAvailability, handleRecommendationDecided, handleVehicleAssigned } from "./reducers/fleet";
import { reject, type HandlerOutcome, type Rejection } from "./reducers/result";
import { handleDriverActivityLogged, handleDriverExceptionReported } from "./reducers/driver-notes";
import { handleEtaUpdated, handleMilestoneAdvanced } from "./reducers/shipments";

export type { Rejection, RejectionCode } from "./reducers/result";

export type ReduceResult =
  | { status: "applied"; state: DomainState; event: DomainEvent }
  /** `state` is the same reference that was passed in. */
  | { status: "rejected"; state: DomainState; event: DomainEvent; rejection: Rejection };

type Handlers = { [T in DomainEventType]: (state: DomainState, event: Extract<DomainEvent, { type: T }>) => HandlerOutcome };

const handlers: Handlers = {
  "approval.decided": handleApprovalDecided,
  "shipment.eta.updated": handleEtaUpdated,
  "shipment.milestone.advanced": handleMilestoneAdvanced,
  "exception.created": handleExceptionCreated,
  "exception.updated": handleExceptionUpdated,
  "appointment.changed": handleAppointmentChanged,
  "dock.assigned": handleDockAssigned,
  "recommendation.decided": handleRecommendationDecided,
  "agent-task.updated": handleAgentTaskUpdated,
  "agent-task.created": handleAgentTaskCreated,
  "vehicle.assigned": handleVehicleAssigned,
  "driver.availability.changed": handleDriverAvailability,
  "driver.exception.reported": handleDriverExceptionReported,
  "driver.activity.logged": handleDriverActivityLogged,
};

function dispatchToHandler(state: DomainState, event: DomainEvent): HandlerOutcome {
  const handler = Object.hasOwn(handlers, event.type)
    ? (handlers[event.type] as (s: DomainState, e: DomainEvent) => HandlerOutcome)
    : undefined;
  return handler ? handler(state, event) : reject("unknown-event-type", `Unknown event type "${String((event as { type: unknown }).type)}".`);
}

export function reduceDomainState(state: DomainState, event: DomainEvent): ReduceResult {
  const refuse = (rejection: Rejection): ReduceResult => ({ status: "rejected", state, event, rejection });

  if (state.processedEventIds[event.id]) {
    return refuse({ code: "duplicate-event", message: `Event ${event.id} was already processed.` });
  }
  if (event.causedBy !== null && !state.processedEventIds[event.causedBy]) {
    return refuse({ code: "unknown-cause", message: `Event ${event.id} was caused by ${event.causedBy}, which has not been processed.` });
  }

  const outcome = dispatchToHandler(state, event);
  if (!outcome.ok) return refuse(outcome.rejection);

  const entry: ActivityEntry = {
    id: event.id,
    type: event.type,
    entityId: event.entityId,
    causedBy: event.causedBy,
    at: event.at,
    summary: outcome.summary,
    event,
  };
  return {
    status: "applied",
    event,
    state: {
      ...outcome.state,
      activity: [entry, ...outcome.state.activity],
      processedEventIds: { ...outcome.state.processedEventIds, [event.id]: true },
    },
  };
}

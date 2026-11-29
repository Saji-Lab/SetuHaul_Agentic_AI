// Shared domain events for the SetuHaul logistics state.
//
// Every state change is described by one of these events and applied through the pure reducer
// in `reducer.ts`. Events carry no behaviour. IDs and timestamps are supplied by the caller
// (the shared demo store, which owns the single mock clock), never generated here.
import type {
  AgentTaskRecord,
  AgentTaskStatus,
  AppointmentSlot,
  AppointmentStatus,
  DockAssignment,
  ExceptionRecord,
  ExceptionSeverity,
  ExceptionStatus,
} from "@/types/operations";
import type { ActivityKind, Availability, DriverExceptionRecord, MilestoneStage } from "@/types/driver";

export type ApprovalDecision = "approve" | "reject" | "execute";
export type RecommendationDecision = "accepted" | "dismissed";

interface EventBase<T extends string, P> {
  /** Unique event ID. A second event with the same ID is rejected as a duplicate. */
  id: string;
  type: T;
  /** The entity the event is about (approval ID, shipment ID, dock ID, ...). */
  entityId: string;
  /** ID of the earlier event that caused this one, or null for a root event. */
  causedBy: string | null;
  /** Naive timestamp "YYYY-MM-DDTHH:mm:ss" from the shared mock clock. */
  at: string;
  payload: P;
}

export type ApprovalDecidedEvent = EventBase<"approval.decided", { decision: ApprovalDecision; reason?: string }>;
export type ShipmentEtaUpdatedEvent = EventBase<"shipment.eta.updated", { eta: string; reason: string; comment?: string }>;
export type ShipmentMilestoneAdvancedEvent = EventBase<"shipment.milestone.advanced", { from: MilestoneStage; to: MilestoneStage }>;
export type ExceptionCreatedEvent = EventBase<"exception.created", { exception: ExceptionRecord }>;
export type ExceptionUpdatedEvent = EventBase<
  "exception.updated",
  { status?: ExceptionStatus; severity?: ExceptionSeverity; owner?: string | null; approvalId?: string | null }
>;
export type AppointmentChangedEvent = EventBase<
  "appointment.changed",
  { status: AppointmentStatus; confirmedSlot?: AppointmentSlot | null; note?: string }
>;
/** `assignment: null` releases the dock. */
export type DockAssignedEvent = EventBase<"dock.assigned", { assignment: DockAssignment | null; scheduledArrival?: string | null }>;
export type RecommendationDecidedEvent = EventBase<"recommendation.decided", { decision: RecommendationDecision }>;
export type AgentTaskUpdatedEvent = EventBase<"agent-task.updated", { status: AgentTaskStatus; resultSummary?: string }>;
/** A new agent task. The ID is supplied by the caller and persisted with the event; it must start as `queued`. */
export type AgentTaskCreatedEvent = EventBase<"agent-task.created", { task: AgentTaskRecord }>;
/** `shipmentId: null` releases the vehicle. */
export type VehicleAssignedEvent = EventBase<"vehicle.assigned", { shipmentId: string | null; summary?: string }>;
export type DriverAvailabilityChangedEvent = EventBase<"driver.availability.changed", { availability: Availability }>;

/**
 * A driver-reported exception. Kept in the activity stream. It changes no entity itself: the
 * Operations exception and agent task are separate `exception.created` / `agent-task.created`
 * events caused by this one (see `driverSession.reportException`).
 */
export type DriverExceptionReportedEvent = EventBase<"driver.exception.reported", { exception: DriverExceptionRecord }>;
/** A driver-facing note on a shipment, e.g. a confirmed chat action. */
export type DriverActivityLoggedEvent = EventBase<"driver.activity.logged", { kind: ActivityKind; message: string }>;

export type DomainEvent =
  | ApprovalDecidedEvent
  | ShipmentEtaUpdatedEvent
  | ShipmentMilestoneAdvancedEvent
  | ExceptionCreatedEvent
  | ExceptionUpdatedEvent
  | AppointmentChangedEvent
  | DockAssignedEvent
  | RecommendationDecidedEvent
  | AgentTaskUpdatedEvent
  | AgentTaskCreatedEvent
  | VehicleAssignedEvent
  | DriverAvailabilityChangedEvent
  | DriverExceptionReportedEvent
  | DriverActivityLoggedEvent;

export type DomainEventType = DomainEvent["type"];

export const DOMAIN_EVENT_TYPES: readonly DomainEventType[] = [
  "approval.decided",
  "shipment.eta.updated",
  "shipment.milestone.advanced",
  "exception.created",
  "exception.updated",
  "appointment.changed",
  "dock.assigned",
  "recommendation.decided",
  "agent-task.updated",
  "agent-task.created",
  "vehicle.assigned",
  "driver.availability.changed",
  "driver.exception.reported",
  "driver.activity.logged",
];

type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/** What a caller supplies. The store adds `id` and `at`; `causedBy` defaults to null. */
export type DomainEventInput = DistributiveOmit<DomainEvent, "id" | "at" | "causedBy"> & { causedBy?: string | null };

/** Structural check used when replaying persisted events. Payload contents are validated by the reducer. */
export function isDomainEvent(value: unknown): value is DomainEvent {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.id === "string" &&
    v.id !== "" &&
    typeof v.type === "string" &&
    (DOMAIN_EVENT_TYPES as readonly string[]).includes(v.type) &&
    typeof v.entityId === "string" &&
    (v.causedBy === null || typeof v.causedBy === "string") &&
    typeof v.at === "string" &&
    typeof v.payload === "object" &&
    v.payload !== null
  );
}

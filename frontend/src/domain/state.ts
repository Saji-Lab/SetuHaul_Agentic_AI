// Shared logistics state model. Pure types and trivial helpers: no browser APIs, no I/O.
//
// Entity shapes reuse the existing UI types (`ApprovalRecord`, `Dock`, `FleetVehicle`, ...) so the
// state is a superset of what each module already renders, not a competing model. Approvals live
// here and ONLY here; `lib/approval-decisions.ts` is a facade over this state.
import type {
  AgentTaskRecord,
  AppointmentRequest,
  ApprovalRecord,
  Dock,
  ExceptionRecord,
  Facility,
  FleetVehicle,
  SchedulingRecommendation,
  ShipmentSummary,
} from "@/types/operations";
import type { Availability, MilestoneStage } from "@/types/driver";
import type { DomainEvent, DomainEventType } from "./events";

export const DOMAIN_STATE_VERSION = 1;

export type EntityMap<T> = Readonly<Record<string, T>>;

export interface ShipmentRecord extends ShipmentSummary {
  /** Driver milestone, or null when no driver is assigned to the shipment in the demo data. */
  milestone: MilestoneStage | null;
}

export interface DriverRecord {
  id: string;
  name: string;
  carrier: string;
  vehicleId: string | null;
  availability: Availability;
  hoursRemaining: number;
  onTimePct: number;
  deliveriesLast30Days: number;
}

export interface CarrierRecord {
  id: string;
  name: string;
}

export type RecommendationStatus = "proposed" | "accepted" | "dismissed";

export interface RecommendationEntry {
  id: string;
  record: SchedulingRecommendation;
  status: RecommendationStatus;
  decidedAt: string | null;
}

/** One line of the activity log, written for every accepted event. */
export interface ActivityEntry {
  /** The accepted event's ID. */
  id: string;
  type: DomainEventType;
  entityId: string;
  causedBy: string | null;
  at: string;
  summary: string;
  /** The accepted event itself, so views can derive their own wording and details. */
  event: DomainEvent;
}

export interface DomainState {
  version: typeof DOMAIN_STATE_VERSION;
  /** The dataset's "now" this state was seeded at. */
  seededAt: string;
  shipments: EntityMap<ShipmentRecord>;
  drivers: EntityMap<DriverRecord>;
  carriers: EntityMap<CarrierRecord>;
  vehicles: EntityMap<FleetVehicle>;
  facilities: EntityMap<Facility>;
  exceptions: EntityMap<ExceptionRecord>;
  appointments: EntityMap<AppointmentRequest>;
  docks: EntityMap<Dock>;
  approvals: EntityMap<ApprovalRecord>;
  recommendations: EntityMap<RecommendationEntry>;
  agentTasks: EntityMap<AgentTaskRecord>;
  /** Newest first. */
  activity: readonly ActivityEntry[];
  /** IDs of every accepted event; used to reject duplicates and validate `causedBy`. */
  processedEventIds: Readonly<Record<string, true>>;
}

/** Seed collections handed to `createDomainState`. Kept separate from mocks so the model has no mock imports. */
export interface DomainSeed {
  seededAt: string;
  shipments: readonly ShipmentRecord[];
  drivers: readonly DriverRecord[];
  carriers: readonly CarrierRecord[];
  vehicles: readonly FleetVehicle[];
  facilities: readonly Facility[];
  exceptions: readonly ExceptionRecord[];
  appointments: readonly AppointmentRequest[];
  docks: readonly Dock[];
  approvals: readonly ApprovalRecord[];
  recommendations: readonly SchedulingRecommendation[];
  agentTasks: readonly AgentTaskRecord[];
}

export function indexById<T extends { id: string }>(items: readonly T[]): EntityMap<T> {
  const map: Record<string, T> = {};
  for (const item of items) map[item.id] = item;
  return map;
}

export function createDomainState(seed: DomainSeed): DomainState {
  return {
    version: DOMAIN_STATE_VERSION,
    seededAt: seed.seededAt,
    shipments: indexById(seed.shipments),
    drivers: indexById(seed.drivers),
    carriers: indexById(seed.carriers),
    vehicles: indexById(seed.vehicles),
    facilities: indexById(seed.facilities),
    exceptions: indexById(seed.exceptions),
    appointments: indexById(seed.appointments),
    docks: indexById(seed.docks),
    approvals: indexById(seed.approvals),
    recommendations: indexById(
      seed.recommendations.map((r) => ({ id: r.id, record: r, status: "proposed" as const, decidedAt: null })),
    ),
    agentTasks: indexById(seed.agentTasks),
    activity: [],
    processedEventIds: {},
  };
}

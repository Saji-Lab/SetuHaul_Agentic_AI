// Pure overlays that apply the shared domain state to the read-only Operations and Carrier data.
//
// The server pages still render the original mock records. These functions layer the canonical
// shipment and driver fields (status, ETA, milestone, availability) from the shared store on top,
// so every module shows the same values. With an untouched state they return their input unchanged.
import type { DomainState } from "@/domain/state";
import { selectDriverDerived } from "@/domain/selectors/driver";
import type { CarrierDashboardSnapshot, CarrierDriver, CarrierShipment } from "@/types/carrier";
import { STAGE_META, type MilestoneStage } from "@/types/driver";
import type {
  AgentTaskRecord,
  ExceptionRecord,
  FacilityScope,
  InboundShipment,
  ShipmentDetail,
  ShipmentMilestone,
  ShipmentSummary,
} from "@/types/operations";
import { diffMinutes } from "@/lib/format";
import { carrierShipments as carrierShipmentSeeds } from "@/services/mocks/mock-carrier";
import { buildDetail } from "@/services/mocks/mock-shipment-ops";

const inScope = (scope: FacilityScope) => (r: { facilityId: string }) => !scope || scope === "all" || r.facilityId === scope;

/**
 * The server-rendered exception list plus any exceptions created in this session, each shared-store
 * version winning over its seed. Same facility scope as the server list; newest detected first.
 * With an untouched state it returns `seed` itself.
 */
export function liveExceptions(seed: ExceptionRecord[], state: DomainState, scope?: FacilityScope): ExceptionRecord[] {
  const seedIds = new Set(seed.map((e) => e.id));
  const generated = Object.values(state.exceptions).filter((e) => !seedIds.has(e.id) && inScope(scope)(e));
  const current = seed.map((e) => state.exceptions[e.id] ?? e);
  if (generated.length === 0 && current.every((e, i) => e === seed[i])) return seed;
  return [...generated, ...current].sort((a, b) => b.detectedAt.localeCompare(a.detectedAt));
}

/** Same merge for agent tasks. Newest created first, matching the server list. */
export function liveAgentTasks(seed: AgentTaskRecord[], state: DomainState, scope?: FacilityScope): AgentTaskRecord[] {
  const seedIds = new Set(seed.map((t) => t.id));
  const generated = Object.values(state.agentTasks).filter((t) => !seedIds.has(t.id) && inScope(scope)(t));
  const current = seed.map((t) => state.agentTasks[t.id] ?? t);
  if (generated.length === 0 && current.every((t, i) => t === seed[i])) return seed;
  return [...generated, ...current].sort((a, b) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id));
}

type Shipping = Pick<ShipmentSummary, "id" | "eta" | "status" | "actualEta">;

/** Applies the canonical status, ETA and arrival time. Returns `base` itself when nothing differs. */
export function liveSummary<T extends Shipping>(base: T, state: DomainState): T {
  const r = state.shipments[base.id];
  if (!r || (r.eta === base.eta && r.status === base.status && r.actualEta === base.actualEta)) return base;
  return { ...base, eta: r.eta, status: r.status, actualEta: r.actualEta };
}

export function liveSummaries<T extends Shipping>(list: T[], state: DomainState): T[] {
  const next = list.map((s) => liveSummary(s, state));
  return next.every((s, i) => s === list[i]) ? list : next;
}

function withDriverArrival(milestones: ShipmentMilestone[], at: string | undefined): ShipmentMilestone[] {
  return milestones.map((m) => {
    if (m.id === "transit") return { ...m, state: "completed" as const };
    if (m.id === "arrival" && m.state !== "completed") {
      return { ...m, state: "completed" as const, at: at ?? m.at, estimated: false, note: "Driver confirmed arrival" };
    }
    if (m.id === "delivery" && m.state === "upcoming") return { ...m, state: "current" as const, note: "Waiting for dock assignment" };
    return m;
  });
}

const PRE_DEPARTURE: readonly MilestoneStage[] = ["assigned", "arrived-pickup", "pickup-completed"];

/**
 * The Operations timeline is derived from shipment status and has no step for "picked up but not yet
 * on the road". For the driver milestones before departure, make the timeline's current step match the
 * canonical milestone instead of defaulting to "In transit".
 */
function withPreDepartureMilestone(milestones: ShipmentMilestone[], stage: MilestoneStage): ShipmentMilestone[] {
  const note = stage === "pickup-completed" ? "Pickup completed; not yet departed" : STAGE_META[stage].label;
  return milestones.map((m) => {
    if (m.id === "booked") return { ...m, state: "completed" as const };
    if (m.id === "pickup") return { ...m, state: "current" as const, note };
    if (m.id === "transit") return { ...m, state: "upcoming" as const, estimated: true };
    return m;
  });
}

/** Operations shipment detail with the shared status, ETA, ETA revisions and driver progress applied. */
export function liveDetail(base: ShipmentDetail, state: DomainState, seed: DomainState): ShipmentDetail {
  const r = state.shipments[base.id];
  if (!r) return base;
  const seedMilestone = seed.shipments[base.id]?.milestone ?? null;
  const summary = liveSummary(base, state);
  const milestoneChanged = r.milestone !== seedMilestone;
  const preDeparture = r.status !== "delivered" && r.milestone !== null && PRE_DEPARTURE.includes(r.milestone);
  const revisions = selectDriverDerived(state).etaRevisions[base.id] ?? [];
  if (summary === base && !milestoneChanged && !preDeparture && revisions.length === 0) return base;

  const rebuilt = summary === base ? base : buildDetail(summary);
  let milestones = rebuilt.milestones;
  let operationalStatus = rebuilt.operationalStatus;
  if (preDeparture && r.milestone) milestones = withPreDepartureMilestone(milestones, r.milestone);
  if (r.status !== "delivered" && milestoneChanged && r.milestone) {
    if (r.milestone === "arrived-destination") {
      milestones = withDriverArrival(milestones, selectDriverDerived(state).stageTimes[base.id]?.["arrived-destination"]);
      operationalStatus = "Driver confirmed arrival at destination; waiting for dock assignment.";
    } else {
      operationalStatus = `${operationalStatus} Latest driver update: ${STAGE_META[r.milestone].label}.`;
    }
  }
  return { ...rebuilt, milestones, operationalStatus, etaHistory: [...base.etaHistory, ...revisions] };
}

/** Inbound board items: delivered shipments leave the board; a driver arrival moves a shipment to Arrived. */
export function liveInbound(items: InboundShipment[], state: DomainState): InboundShipment[] {
  const derived = selectDriverDerived(state);
  let changed = false;
  const next = items.flatMap((item) => {
    const shipment = liveSummary(item.shipment, state);
    if (shipment.status === "delivered") {
      changed = true;
      return [];
    }
    if (item.stage !== "expected" && item.stage !== "delayed") {
      if (shipment === item.shipment) return [item];
      changed = true;
      return [{ ...item, shipment }];
    }
    const arrivedAt = state.shipments[item.shipment.id]?.milestone === "arrived-destination"
      ? derived.stageTimes[item.shipment.id]?.["arrived-destination"]
      : undefined;
    if (arrivedAt) {
      changed = true;
      return [{ ...item, shipment, stage: "arrived" as const, arrivedAt, note: "Driver confirmed arrival at destination." }];
    }
    const stage = shipment.status === "delayed" ? ("delayed" as const) : ("expected" as const);
    if (stage === item.stage && shipment === item.shipment) return [item];
    changed = true;
    const note = stage === item.stage ? item.note : stage === "delayed" ? "Running behind plan." : "On schedule to arrive.";
    return [{ ...item, shipment, stage, note }];
  });
  return changed ? next : items;
}

export function liveCarrierShipments(list: CarrierShipment[], state: DomainState): CarrierShipment[] {
  const next = list.map((s) => {
    const r = state.shipments[s.id];
    if (!r || (r.eta === s.eta && r.status === s.status && r.actualEta === (s.actualEta ?? null))) return s;
    return { ...s, status: r.status, eta: r.eta, actualEta: r.actualEta, delayMinutes: diffMinutes(s.plannedEta, r.eta) };
  });
  return next.every((s, i) => s === list[i]) ? list : next;
}

/** Availability comes from the shared driver record; shipment-derived fields follow the live shipments. */
export function liveCarrierDrivers(drivers: CarrierDriver[], state: DomainState): CarrierDriver[] {
  const shipments = liveCarrierShipments(carrierShipmentSeeds, state);
  return drivers.map((d) => {
    const record = state.drivers[d.id];
    const mine = shipments.filter((s) => s.driverId === d.id && s.status !== "delivered");
    const current = [...mine].sort((a, b) => a.eta.localeCompare(b.eta))[0]?.id ?? null;
    const next = {
      ...d,
      availability: record?.availability ?? d.availability,
      currentShipmentId: current,
      assignedShipmentCount: mine.length,
      openExceptions: mine.filter((s) => s.exception !== null).length,
    };
    const same =
      next.availability === d.availability &&
      next.currentShipmentId === d.currentShipmentId &&
      next.assignedShipmentCount === d.assignedShipmentCount &&
      next.openExceptions === d.openExceptions;
    return same ? d : next;
  });
}

export function liveCarrierDashboard(data: CarrierDashboardSnapshot, state: DomainState): CarrierDashboardSnapshot {
  const recent = liveCarrierShipments(data.recentShipments, state);
  const drivers = Object.values(state.drivers);
  const activeDrivers = drivers.filter((d) => d.availability === "on-route").length;
  if (recent === data.recentShipments && activeDrivers === data.activeDrivers) return data;
  const open = recent.filter((s) => s.status !== "delivered");
  return {
    ...data,
    activeDrivers,
    delayedShipments: open.filter((s) => s.status === "delayed" || s.delayMinutes > 15),
    pendingExceptions: open.filter((s) => s.exception !== null),
    recentShipments: recent,
  };
}

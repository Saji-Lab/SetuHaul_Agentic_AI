// Pure helpers that combine assigned shipments with this browser session's simulated changes.
import { diffMinutes } from "@/lib/format";
import {
  MILESTONE_STAGES,
  type DriverActivity,
  type DriverExceptionRecord,
  type DriverSeed,
  type DriverShipmentBase,
  type DriverShipmentView,
  type MilestoneStage,
} from "@/types/driver";
import type { ShipmentStatus } from "@/types/operations";

/** Slippage beyond this many minutes counts as delayed. */
export const DELAY_THRESHOLD_MINUTES = 15;

export interface SessionOverlay {
  stages: Record<string, MilestoneStage>;
  stageTimes: Record<string, Partial<Record<MilestoneStage, string>>>;
  etas: Record<string, string>;
  /** Canonical shipment status from the shared store. When absent it is derived from the ETA. */
  statuses?: Record<string, ShipmentStatus>;
  activity: DriverActivity[];
  exceptions: DriverExceptionRecord[];
}

export interface DriverBootstrap {
  shipments: DriverShipmentBase[];
  seed: DriverSeed;
}

export function nextStage(stage: MilestoneStage): MilestoneStage | null {
  const i = MILESTONE_STAGES.indexOf(stage);
  return MILESTONE_STAGES[i + 1] ?? null;
}

/** Only the immediately following stage is a valid transition. */
export function canTransition(from: MilestoneStage, to: MilestoneStage): boolean {
  return nextStage(from) === to;
}

function resolveStatus(base: DriverShipmentBase, stage: MilestoneStage, eta: string, hasEtaOverride: boolean): ShipmentStatus {
  if (stage === "delivery-completed") return "delivered";
  if (hasEtaOverride) return diffMinutes(base.plannedEta, eta) > DELAY_THRESHOLD_MINUTES ? "delayed" : "in-transit";
  return base.status;
}

export function resolveShipments(data: DriverBootstrap, overlay: SessionOverlay): DriverShipmentView[] {
  const byTime = (a: { at: string }, b: { at: string }) => b.at.localeCompare(a.at);
  const activity = [...overlay.activity, ...data.seed.activity].sort(byTime);
  const exceptions = [...overlay.exceptions, ...data.seed.exceptions];

  return data.shipments.map((base) => {
    const stage = overlay.stages[base.id] ?? base.initialStage;
    const eta = overlay.etas[base.id] ?? base.eta;
    const status = overlay.statuses?.[base.id] ?? resolveStatus(base, stage, eta, base.id in overlay.etas);
    return {
      ...base,
      stage,
      eta,
      status,
      stageTimes: { ...data.seed.stageTimes[base.id], ...overlay.stageTimes[base.id] },
      activity: activity.filter((a) => a.shipmentId === base.id),
      exceptions: exceptions
        .filter((e) => e.shipmentId === base.id)
        .sort((a, b) => b.reportedAt.localeCompare(a.reportedAt)),
      minutesPastAppointment: diffMinutes(base.delivery.at, eta),
      isActive: stage !== "delivery-completed",
    };
  });
}

/** The shipment the driver is working on: the open one with the earliest ETA. */
export function findActiveShipment(shipments: DriverShipmentView[]): DriverShipmentView | null {
  return [...shipments].filter((s) => s.isActive).sort((a, b) => a.eta.localeCompare(b.eta))[0] ?? null;
}

export function isDelayed(s: DriverShipmentView): boolean {
  return s.isActive && s.status === "delayed";
}

export function hasDriverReportedException(s: DriverShipmentView): boolean {
  return s.exceptions.some((e) => e.source !== "operations");
}

export interface PendingAction {
  id: string;
  shipmentId: string;
  label: string;
  href: string;
}

/** Things the driver still needs to do, derived from stage and exception state. */
export function pendingActions(shipments: DriverShipmentView[], stageAction: (s: MilestoneStage) => string): PendingAction[] {
  return shipments.flatMap((s) => {
    if (!s.isActive) return [];
    const items: PendingAction[] = [];
    if (isDelayed(s) && !hasDriverReportedException(s)) {
      items.push({
        id: `${s.id}-report`,
        shipmentId: s.id,
        label: `${s.id} is running late. Report the reason.`,
        href: `/driver/exceptions?shipment=${s.id}`,
      });
    }
    const next = nextStage(s.stage);
    if (next) {
      items.push({
        id: `${s.id}-${next}`,
        shipmentId: s.id,
        label: `${s.id}: confirm "${stageAction(next)}" when it happens.`,
        href: `/driver/shipments/${s.id}`,
      });
    }
    return items;
  });
}

export const isToday = (iso: string, nowIso: string): boolean => iso.slice(0, 10) === nowIso.slice(0, 10);

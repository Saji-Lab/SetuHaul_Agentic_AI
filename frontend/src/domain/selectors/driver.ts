import { STAGE_META, type DriverActivity, type DriverExceptionRecord, type MilestoneStage } from "@/types/driver";
import type { EtaRevision } from "@/types/operations";
import type { DomainState } from "../state";

/** Compact "2026-11-23 16:40" form used in driver-facing messages. */
const shortTime = (iso: string) => iso.replace("T", " ").slice(0, 16);

export interface DriverDerived {
  /** Driver-facing activity, newest first. */
  activity: DriverActivity[];
  /** Driver-reported exceptions, newest first. */
  exceptions: DriverExceptionRecord[];
  /** When each milestone was confirmed in this session. */
  stageTimes: Record<string, Partial<Record<MilestoneStage, string>>>;
  /** ETA revisions made in this session, oldest first. */
  etaRevisions: Record<string, EtaRevision[]>;
}

const cache = new WeakMap<object, DriverDerived>();

/**
 * Everything the driver app and Operations views derive from the shared activity stream.
 * Memoised per state, so repeated calls return the same object until an event is accepted.
 */
export function selectDriverDerived(state: DomainState): DriverDerived {
  const hit = cache.get(state.activity);
  if (hit) return hit;
  const out: DriverDerived = { activity: [], exceptions: [], stageTimes: {}, etaRevisions: {} };
  // `state.activity` is newest first; walk oldest first so per-shipment lists build in order.
  for (const { event: e } of [...state.activity].reverse()) {
    const push = (a: Omit<DriverActivity, "id" | "at" | "simulated">) =>
      out.activity.unshift({ ...a, id: e.id, at: e.at, simulated: true });
    switch (e.type) {
      case "shipment.milestone.advanced":
        (out.stageTimes[e.entityId] ??= {})[e.payload.to] = e.at;
        push({ shipmentId: e.entityId, kind: "milestone", message: `${STAGE_META[e.payload.to].label} (simulated update)` });
        break;
      case "shipment.eta.updated": {
        (out.etaRevisions[e.entityId] ??= []).push({ recordedAt: e.at, eta: e.payload.eta, reason: e.payload.reason });
        // An ETA caused by another event (exception report, chat) is described by that event instead.
        if (e.causedBy === null) {
          const { eta, reason, comment } = e.payload;
          push({ shipmentId: e.entityId, kind: "eta-update", message: `ETA changed to ${shortTime(eta)}: ${reason}${comment ? ` (${comment})` : ""}` });
        }
        break;
      }
      case "driver.exception.reported":
        out.exceptions.unshift(e.payload.exception);
        push({ shipmentId: e.entityId, kind: "exception", message: `Exception reported: ${e.payload.exception.description}` });
        break;
      case "driver.activity.logged":
        push({ shipmentId: e.entityId, kind: e.payload.kind, message: e.payload.message });
        break;
      default:
        break;
    }
  }
  cache.set(state.activity, out);
  return out;
}

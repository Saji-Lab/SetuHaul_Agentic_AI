"use client";

// Driver session facade over the shared domain store (`lib/demo-store.ts`).
//
// Shipment milestones, ETAs, driver availability, timestamps and activity all live in the shared
// store and are changed only by dispatching domain events. This module keeps the original public
// API (`driverSession`, `useDriverSession`, `useSessionReady`, `mockNow`, `DriverSessionState`) and
// owns just the genuinely driver-local UI state: signed-in flag and the chat conversation.
// Nothing is sent anywhere; both stores live in this tab's sessionStorage.
import { useSyncExternalStore } from "react";
import { selectAgentTasksForException, nextAgentTaskId } from "@/domain/selectors/agents";
import { selectDriverDerived } from "@/domain/selectors/driver";
import { findReusableException, nextExceptionId, resolveShipmentFacility } from "@/domain/selectors/exceptions";
import type { AgentTaskRecord, ExceptionRecord, ExceptionSeverity, ShipmentStatus } from "@/types/operations";
import { demoStore, type DemoStore, type StorageLike } from "@/lib/demo-store";
import { canTransition, type SessionOverlay } from "@/lib/driver-shipments";
import {
  EMPTY_CHAT_FLOW,
  EXCEPTION_CATEGORY_LABELS,
  type Availability,
  type ChatEffect,
  type ChatFlow,
  type ChatMessage,
  type DriverExceptionRecord,
  type ExceptionCategory,
  type MilestoneStage,
} from "@/types/driver";

const STORAGE_KEY = "setuhaul.driver-session.v2";
/** Pre-8.2 key that held all driver state. It is ignored and removed. */
const LEGACY_STORAGE_KEY = "setuhaul.driver-demo.v1";

const STALE_MESSAGE = "This shipment has already moved on. Refresh the page.";
const STEP_MESSAGE = "That step cannot be confirmed yet. Complete the earlier steps first.";
const PAST_ETA_MESSAGE = "The new ETA can't be in the past.";

// ---- driver report -> Operations records (simulated; no model and no dispatcher involved) ----

/** The existing Exception Resolution Agent that receives driver-raised exceptions. */
const RESOLUTION_AGENT = { id: "AGT-106", name: "Exception Resolution Agent" } as const;

const BASE_SEVERITY: Record<ExceptionCategory, ExceptionSeverity> = {
  "vehicle-breakdown": "high",
  "weather-delay": "medium",
  "traffic-delay": "medium",
  "appointment-delay": "medium",
  "vehicle-app-issue": "low",
  other: "low",
};
const SEVERITY_ORDER: ExceptionSeverity[] = ["low", "medium", "high", "critical"];

/** Category sets the base severity; a delay of four hours or more raises it one level. */
function severityFor(r: DriverExceptionRecord): ExceptionSeverity {
  const base = SEVERITY_ORDER.indexOf(BASE_SEVERITY[r.category]);
  const bump = r.delayMinutes >= 240 ? 1 : 0;
  return SEVERITY_ORDER[Math.min(SEVERITY_ORDER.length - 1, base + bump)];
}

const RECOMMENDED_ACTION: Record<ExceptionCategory, string> = {
  "vehicle-breakdown": "Arrange roadside support or a replacement vehicle and review the dock appointment.",
  "traffic-delay": "Confirm the revised ETA and check whether the dock appointment is still achievable.",
  "weather-delay": "Monitor conditions, confirm the revised ETA and re-time the dock slot if needed.",
  "appointment-delay": "Ask the facility for the next free dock slot and update the appointment.",
  "vehicle-app-issue": "Confirm the driver can continue using the carrier's backup process.",
  other: "Contact the driver and decide the next step.",
};

function buildOperationsException(r: DriverExceptionRecord, id: string, facilityId: string, carrier: string): ExceptionRecord {
  return {
    id,
    type: EXCEPTION_CATEGORY_LABELS[r.category],
    severity: severityFor(r),
    status: "open",
    shipmentId: r.shipmentId,
    facilityId,
    carrier,
    detectedAt: r.reportedAt,
    owner: null,
    recommendedAction: RECOMMENDED_ACTION[r.category],
    approvalId: null,
    category: r.category,
    source: "driver",
  };
}

function buildAgentTask(r: DriverExceptionRecord, id: string, exceptionId: string, facilityId: string, priority: ExceptionSeverity): AgentTaskRecord {
  return {
    id,
    agentId: RESOLUTION_AGENT.id,
    agentName: RESOLUTION_AGENT.name,
    type: "Exception investigation",
    shipmentId: r.shipmentId,
    exceptionId,
    approvalId: null,
    facilityId,
    status: "queued",
    priority,
    createdAt: r.reportedAt,
    startedAt: null,
    completedAt: null,
    durationMinutes: null,
    resultSummary: `Queued (simulated): investigate the ${EXCEPTION_CATEGORY_LABELS[r.category].toLowerCase()} the driver reported on ${r.shipmentId}.`,
  };
}

/** The driver-only UI state. Everything else in `DriverSessionState` is derived from the shared store. */
interface LocalState {
  signedIn: boolean;
  /** Mock "now" shown at sign-in. Informational; timestamps come from the shared clock. */
  baseNow: string | null;
  /** Counter for chat message IDs. */
  seq: number;
  chatMessages: ChatMessage[];
  chatFlow: ChatFlow;
}

export interface DriverSessionState extends SessionOverlay, LocalState {
  /** Canonical shipment statuses from the shared store. */
  statuses: Record<string, ShipmentStatus>;
}

const INITIAL_LOCAL: LocalState = { signedIn: false, baseNow: null, seq: 0, chatMessages: [], chatFlow: EMPTY_CHAT_FLOW };

export interface DriverSessionOptions {
  store?: DemoStore;
  /** `null` disables persistence of the local state. Defaults to `window.sessionStorage` when available. */
  storage?: StorageLike | null;
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

export function createDriverSession(options: DriverSessionOptions = {}) {
  const store = options.store ?? demoStore;
  const storage = (): StorageLike | null => (options.storage === undefined ? defaultStorage() : options.storage);

  let local: LocalState | null = null;
  const listeners = new Set<() => void>();

  function load(): LocalState {
    if (local) return local;
    local = INITIAL_LOCAL;
    const s = storage();
    if (!s) return local;
    try {
      s.removeItem(LEGACY_STORAGE_KEY);
      const raw = s.getItem(STORAGE_KEY);
      if (raw) {
        const p = JSON.parse(raw) as Partial<LocalState>;
        local = {
          signedIn: p.signedIn === true,
          baseNow: typeof p.baseNow === "string" ? p.baseNow : null,
          seq: typeof p.seq === "number" ? p.seq : 0,
          chatMessages: Array.isArray(p.chatMessages) ? p.chatMessages : [],
          chatFlow: p.chatFlow && typeof p.chatFlow === "object" ? p.chatFlow : EMPTY_CHAT_FLOW,
        };
      }
    } catch {
      local = INITIAL_LOCAL;
    }
    return local;
  }

  function commit(next: LocalState) {
    local = next;
    try {
      storage()?.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Storage may be unavailable (private mode); the in-memory state still works.
    }
    listeners.forEach((l) => l());
  }

  // ---- combined snapshot: local UI state + overlay derived from the shared store ----

  type Combined = DriverSessionState;
  let cache: { local: LocalState; domain: object; value: Combined } | null = null;

  function combine(l: LocalState, domain: ReturnType<DemoStore["getSnapshot"]>): Combined {
    if (cache && cache.local === l && cache.domain === domain) return cache.value;
    const derived = selectDriverDerived(domain);
    const stages: Record<string, MilestoneStage> = {};
    const etas: Record<string, string> = {};
    const statuses: Record<string, ShipmentStatus> = {};
    for (const s of Object.values(domain.shipments)) {
      if (s.milestone) stages[s.id] = s.milestone;
      etas[s.id] = s.eta;
      statuses[s.id] = s.status;
    }
    const value: Combined = {
      ...l,
      stages,
      etas,
      statuses,
      stageTimes: derived.stageTimes,
      activity: derived.activity,
      exceptions: derived.exceptions,
    };
    cache = { local: l, domain, value };
    return value;
  }

  let serverCache: { domain: object; value: Combined } | null = null;
  function getServerSnapshot(): Combined {
    const domain = store.getServerSnapshot();
    if (serverCache?.domain === domain) return serverCache.value;
    const value = combine(INITIAL_LOCAL, domain);
    cache = null; // the shared cache must not hold a server-only combination
    serverCache = { domain, value };
    return value;
  }

  const getSnapshot = (): Combined => combine(load(), store.getSnapshot());

  function subscribe(listener: () => void) {
    listeners.add(listener);
    const unsubscribeStore = store.subscribe(listener);
    return () => {
      listeners.delete(listener);
      unsubscribeStore();
    };
  }

  // ---- actions ----

  const currentEta = (shipmentId: string) => store.getSnapshot().shipments[shipmentId]?.eta;

  const api = {
    signIn(baseNow: string) {
      commit({ ...INITIAL_LOCAL, signedIn: true, baseNow });
    },

    signOut() {
      commit(INITIAL_LOCAL);
    },

    /** Moves a shipment one step forward. Returns an error message when the transition is not allowed. */
    advanceStage(shipmentId: string, from: MilestoneStage, to: MilestoneStage): string | null {
      const current = store.getSnapshot().shipments[shipmentId]?.milestone ?? from;
      if (current !== from) return STALE_MESSAGE;
      if (!canTransition(from, to)) return STEP_MESSAGE;
      const result = store.dispatch({ type: "shipment.milestone.advanced", entityId: shipmentId, payload: { from, to } });
      if (result.status === "applied") return null;
      return result.rejection.code === "entity-immutable" ? STEP_MESSAGE : result.rejection.message;
    },

    /** Records a new ETA. Returns an error message when it is rejected, otherwise null. */
    updateEta(shipmentId: string, eta: string, reason: string, comment: string): string | null {
      if (eta < store.clock.now()) return PAST_ETA_MESSAGE;
      const result = store.dispatch({
        type: "shipment.eta.updated",
        entityId: shipmentId,
        payload: { eta, reason, ...(comment ? { comment } : {}) },
      });
      return result.status === "applied" ? null : result.rejection.message;
    },

    /**
     * Records a driver report and escalates it to Operations, all through domain events:
     *
     *   driver.exception.reported            root, carries the Operations exception and task IDs
     *   ├─ shipment.eta.updated              when the report revises the ETA
     *   └─ exception.created                 skipped when an open/investigating exception of the same
     *      │                                 category already exists on the shipment (it is reused)
     *      └─ agent-task.created             skipped when the exception already has any agent task
     *
     * Operations IDs (`EX-3xxx`, `TK-6xxx`) are chosen here, before dispatch, so they are part of the
     * persisted events and replay identically after a reload.
     */
    reportException(
      input: Omit<DriverExceptionRecord, "id" | "reportedAt" | "source" | "simulated" | "operationsExceptionId" | "agentTaskId">,
      source: "form" | "chat",
    ): DriverExceptionRecord {
      const before = store.getSnapshot();
      const count = selectDriverDerived(before).exceptions.length;
      const reusable = before.shipments[input.shipmentId] ? findReusableException(before, input.shipmentId, input.category) : undefined;
      const exceptionId = reusable?.id ?? nextExceptionId(before);
      const existingTask = reusable ? selectAgentTasksForException(before, reusable.id)[0] : undefined;
      const taskId = existingTask?.id ?? nextAgentTaskId(before);

      const record: DriverExceptionRecord = {
        ...input,
        id: `EX-SIM-${1001 + count}`,
        reportedAt: store.clock.now(),
        source,
        simulated: true,
        operationsExceptionId: exceptionId,
        agentTaskId: taskId,
      };
      const reported = store.dispatch({ type: "driver.exception.reported", entityId: input.shipmentId, payload: { exception: record } });
      if (reported.status !== "applied") return record;

      if (input.revisedEta && input.revisedEta !== currentEta(input.shipmentId)) {
        store.dispatch({
          type: "shipment.eta.updated",
          entityId: input.shipmentId,
          causedBy: reported.event.id,
          payload: { eta: input.revisedEta, reason: `Exception reported: ${EXCEPTION_CATEGORY_LABELS[input.category]}` },
        });
      }

      const shipment = before.shipments[input.shipmentId];
      const facilityId = reusable?.facilityId ?? resolveShipmentFacility(before, input.shipmentId);
      let cause = reported.event.id;
      if (!reusable) {
        const created = store.dispatch({
          type: "exception.created",
          entityId: exceptionId,
          causedBy: cause,
          payload: { exception: buildOperationsException(record, exceptionId, facilityId, shipment.carrier) },
        });
        if (created.status !== "applied") return record;
        cause = created.event.id;
      }
      if (!existingTask) {
        const severity = reusable?.severity ?? severityFor(record);
        store.dispatch({
          type: "agent-task.created",
          entityId: taskId,
          causedBy: cause,
          payload: { task: buildAgentTask(record, taskId, exceptionId, facilityId, severity) },
        });
      }
      return record;
    },

    /** Applies a confirmed chat proposal. Returns the created exception, if any. */
    applyChatEffect(effect: ChatEffect): DriverExceptionRecord | null {
      let created: DriverExceptionRecord | null = null;
      if (effect.exception) {
        created = api.reportException({ ...effect.exception, revisedEta: effect.newEta }, "chat");
      }
      const note = store.dispatch({
        type: "driver.activity.logged",
        entityId: effect.shipmentId,
        payload: { kind: "chat", message: effect.activityMessage },
      });
      if (!effect.exception && effect.newEta && effect.newEta !== currentEta(effect.shipmentId)) {
        store.dispatch({
          type: "shipment.eta.updated",
          entityId: effect.shipmentId,
          causedBy: note.status === "applied" ? note.event.id : null,
          payload: { eta: effect.newEta, reason: "Updated via chat" },
        });
      }
      return created;
    },

    /** Changes a driver's availability in the shared driver record. Returns an error message or null. */
    setAvailability(driverId: string, availability: Availability): string | null {
      const result = store.dispatch({ type: "driver.availability.changed", entityId: driverId, payload: { availability } });
      return result.status === "applied" ? null : result.rejection.message;
    },

    get: getSnapshot,

    /** Appends chat messages (assigning ids and shared-clock times) and stores the new conversation flow. */
    chatPush(drafts: Omit<ChatMessage, "id" | "at">[], chatFlow: ChatFlow, opening: ChatMessage[] = []) {
      const s = load();
      const at = store.clock.now();
      const base = s.chatMessages.length > 0 ? s.chatMessages : opening;
      const added = drafts.map((d, i) => ({ ...d, id: `msg-${s.seq + i + 1}`, at }));
      commit({ ...s, seq: s.seq + drafts.length, chatMessages: [...base, ...added], chatFlow });
    },

    /** Marks the still-pending proposal card as confirmed or cancelled. */
    chatResolveProposal(state: "confirmed" | "cancelled") {
      const s = load();
      commit({
        ...s,
        chatMessages: s.chatMessages.map((m) =>
          m.card?.kind === "proposal" && m.card.state === "pending" ? { ...m, card: { ...m.card, state } } : m,
        ),
      });
    },

    chatClear() {
      commit({ ...load(), chatMessages: [], chatFlow: EMPTY_CHAT_FLOW });
    },
  };

  return { api, subscribe, getSnapshot, getServerSnapshot, now: () => store.clock.now() };
}

const shared = createDriverSession();

export const driverSession = shared.api;

export function useDriverSession(): DriverSessionState {
  return useSyncExternalStore(shared.subscribe, shared.getSnapshot, shared.getServerSnapshot);
}

/** False during server render and hydration, true afterwards. Gates anything that reads the session. */
export function useSessionReady(): boolean {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}

/** The shared mock clock's current time. Call from event handlers only (it changes between renders). */
export function mockNow(): string {
  return shared.now();
}

"use client";

// Browser-session store for the simulated Driver Application.
// Nothing here is sent anywhere: it lives in memory and sessionStorage for this tab only.
import { useSyncExternalStore } from "react";
import { shiftTimestamp } from "@/lib/format";
import { canTransition, type SessionOverlay } from "@/lib/driver-shipments";
import {
  EMPTY_CHAT_FLOW,
  STAGE_META,
  type ChatEffect,
  type ChatFlow,
  type ChatMessage,
  type DriverActivity,
  type DriverExceptionRecord,
  type MilestoneStage,
} from "@/types/driver";

const STORAGE_KEY = "setuhaul.driver-demo.v1";

export interface DriverSessionState extends SessionOverlay {
  signedIn: boolean;
  /** Mock "now" when the session began, and the real time it began (ms). */
  baseNow: string | null;
  startedAt: number;
  seq: number;
  chatMessages: ChatMessage[];
  chatFlow: ChatFlow;
}

const INITIAL: DriverSessionState = {
  signedIn: false,
  baseNow: null,
  startedAt: 0,
  seq: 0,
  stages: {},
  stageTimes: {},
  etas: {},
  activity: [],
  exceptions: [],
  chatMessages: [],
  chatFlow: EMPTY_CHAT_FLOW,
};

let state: DriverSessionState | null = null;
const listeners = new Set<() => void>();

function load(): DriverSessionState {
  if (state) return state;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    state = raw ? { ...INITIAL, ...(JSON.parse(raw) as Partial<DriverSessionState>) } : INITIAL;
  } catch {
    state = INITIAL;
  }
  return state;
}

function commit(next: DriverSessionState) {
  state = next;
  try {
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Storage may be unavailable (private mode); the in-memory state still works.
  }
  listeners.forEach((l) => l());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useDriverSession(): DriverSessionState {
  return useSyncExternalStore(subscribe, load, () => INITIAL);
}

/** False during server render and hydration, true afterwards. Gates anything that reads the session. */
export function useSessionReady(): boolean {
  return useSyncExternalStore(
    () => () => {},
    () => true,
    () => false,
  );
}

/** Mock clock: the dataset's "now" advanced by real elapsed minutes. Call from event handlers only. */
function clock(s: DriverSessionState): string {
  const elapsed = Math.floor((Date.now() - s.startedAt) / 60000);
  return shiftTimestamp(s.baseNow ?? "2026-11-23T12:00:00", elapsed);
}

export function mockNow(): string {
  return clock(load());
}

function addActivity(s: DriverSessionState, a: Omit<DriverActivity, "id" | "at" | "simulated">): DriverSessionState {
  const entry: DriverActivity = { ...a, id: `ACT-SIM-${s.seq + 1}`, at: clock(s), simulated: true };
  return { ...s, seq: s.seq + 1, activity: [entry, ...s.activity] };
}

export const driverSession = {
  signIn(baseNow: string) {
    commit({ ...INITIAL, signedIn: true, baseNow, startedAt: Date.now() });
  },

  signOut() {
    commit(INITIAL);
  },

  /** Moves a shipment one step forward. Returns an error message when the transition is not allowed. */
  advanceStage(shipmentId: string, from: MilestoneStage, to: MilestoneStage): string | null {
    const s = load();
    if ((s.stages[shipmentId] ?? from) !== from) return "This shipment has already moved on. Refresh the page.";
    if (!canTransition(from, to)) return "That step cannot be confirmed yet. Complete the earlier steps first.";
    const withStage: DriverSessionState = {
      ...s,
      stages: { ...s.stages, [shipmentId]: to },
      stageTimes: { ...s.stageTimes, [shipmentId]: { ...s.stageTimes[shipmentId], [to]: clock(s) } },
    };
    commit(addActivity(withStage, { shipmentId, kind: "milestone", message: `${STAGE_META[to].label} (simulated update)` }));
    return null;
  },

  updateEta(shipmentId: string, eta: string, reason: string, comment: string) {
    const s = load();
    const message = `ETA changed to ${eta.replace("T", " ").slice(0, 16)}: ${reason}${comment ? ` (${comment})` : ""}`;
    commit(addActivity({ ...s, etas: { ...s.etas, [shipmentId]: eta } }, { shipmentId, kind: "eta-update", message }));
  },

  reportException(
    input: Omit<DriverExceptionRecord, "id" | "reportedAt" | "source" | "simulated">,
    source: "form" | "chat",
  ): DriverExceptionRecord {
    const s = load();
    const record: DriverExceptionRecord = {
      ...input,
      id: `EX-SIM-${1001 + s.exceptions.length}`,
      reportedAt: clock(s),
      source,
      simulated: true,
    };
    const etas = input.revisedEta ? { ...s.etas, [input.shipmentId]: input.revisedEta } : s.etas;
    commit(
      addActivity(
        { ...s, etas, exceptions: [record, ...s.exceptions] },
        { shipmentId: input.shipmentId, kind: "exception", message: `Exception reported: ${input.description}` },
      ),
    );
    return record;
  },

  /** Applies a confirmed chat proposal. Returns the created exception, if any. */
  applyChatEffect(effect: ChatEffect): DriverExceptionRecord | null {
    let created: DriverExceptionRecord | null = null;
    if (effect.exception) {
      created = driverSession.reportException({ ...effect.exception, revisedEta: effect.newEta }, "chat");
    } else if (effect.newEta) {
      const s = load();
      commit({ ...s, etas: { ...s.etas, [effect.shipmentId]: effect.newEta } });
    }
    const s = load();
    commit(addActivity(s, { shipmentId: effect.shipmentId, kind: "chat", message: effect.activityMessage }));
    return created;
  },

  get: load,

  /** Appends chat messages (assigning ids and mock-clock times) and stores the new conversation flow. */
  chatPush(drafts: Omit<ChatMessage, "id" | "at">[], chatFlow: ChatFlow, opening: ChatMessage[] = []) {
    const s = load();
    const at = clock(s);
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

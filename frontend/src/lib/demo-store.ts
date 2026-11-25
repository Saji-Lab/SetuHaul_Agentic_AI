"use client";

// One shared demo store per browser tab, built on the pure domain reducer.
//
// - useSyncExternalStore-compatible: `subscribe`, `getSnapshot`, `getServerSnapshot`.
// - The snapshot is the immutable DomainState and only changes when an event is accepted.
// - Persistence is the ordered list of accepted events in sessionStorage (versioned). On load the
//   events are replayed over the seed, so the seed stays the single source of truth and stale or
//   malformed storage can never put the state into a shape the reducer would not produce.
// - Nothing touches `window` until first client use, so server rendering is safe.
// - Timestamps come from one MockClock; IDs come from one counter.
import { useSyncExternalStore } from "react";
import { isDomainEvent, type DomainEvent, type DomainEventInput } from "@/domain/events";
import { reduceDomainState, type Rejection } from "@/domain/reducer";
import type { DomainState } from "@/domain/state";
import { createMockClock, type MockClock } from "@/lib/mock-clock";
import { DOMAIN_SEED_NOW, createSeedState } from "@/services/mocks/mock-domain-state";

export const DEMO_STORAGE_KEY = "setuhaul.demo-state";
export const DEMO_STORAGE_VERSION = 1;

/** The subset of the Web Storage API the store uses. */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

interface PersistedState {
  version: typeof DEMO_STORAGE_VERSION;
  /** Mock time when the state was saved, so a reload does not rewind the clock. */
  clockNow: string;
  events: DomainEvent[];
}

export type DispatchResult =
  | { status: "applied"; event: DomainEvent; state: DomainState }
  | { status: "rejected"; event: DomainEvent; rejection: Rejection };

export interface DemoStore {
  subscribe(listener: () => void): () => void;
  getSnapshot(): DomainState;
  getServerSnapshot(): DomainState;
  /** Stamps the input with the next event ID and the mock clock's time, then applies it. */
  dispatch(input: DomainEventInput): DispatchResult;
  /** Applies a fully formed event (for replays and tests). */
  dispatchEvent(event: DomainEvent): DispatchResult;
  /** Restores the original demo seed, clears persisted state and rewinds the clock. */
  reset(): void;
  /** Accepted events in order, as persisted. */
  getEvents(): readonly DomainEvent[];
  readonly clock: MockClock;
}

export interface DemoStoreOptions {
  /** Returns the seed state. Defaults to the mock-data seed. */
  seed?: () => DomainState;
  /** Storage to persist to; `null` disables persistence. Defaults to `window.sessionStorage` when available. */
  storage?: StorageLike | null | (() => StorageLike | null);
  clock?: MockClock;
  storageKey?: string;
  /** Prefix for generated event IDs. */
  idPrefix?: string;
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null; // Access can throw (privacy modes, sandboxed frames).
  }
}

export function createDemoStore(options: DemoStoreOptions = {}): DemoStore {
  const seed = options.seed ?? createSeedState;
  const key = options.storageKey ?? DEMO_STORAGE_KEY;
  const prefix = options.idPrefix ?? "evt-";
  const resolveStorage = (): StorageLike | null => {
    const s = options.storage;
    if (s === undefined) return defaultStorage();
    return typeof s === "function" ? s() : s;
  };
  const clock = options.clock ?? createMockClock({ start: seed().seededAt ?? DOMAIN_SEED_NOW });

  const listeners = new Set<() => void>();
  let state: DomainState = seed();
  let events: DomainEvent[] = [];
  let seq = 1;
  let initialised = false;

  function persist() {
    const storage = resolveStorage();
    if (!storage) return;
    try {
      const payload: PersistedState = { version: DEMO_STORAGE_VERSION, clockNow: clock.now(), events };
      storage.setItem(key, JSON.stringify(payload));
    } catch {
      // Quota exceeded or storage disabled: the in-memory state stays authoritative.
    }
  }

  function load() {
    const storage = resolveStorage();
    if (!storage) return;
    try {
      const raw = storage.getItem(key);
      if (raw === null) return;
      const parsed: unknown = JSON.parse(raw);
      if (
        typeof parsed !== "object" ||
        parsed === null ||
        (parsed as PersistedState).version !== DEMO_STORAGE_VERSION ||
        typeof (parsed as PersistedState).clockNow !== "string" ||
        !Array.isArray((parsed as PersistedState).events)
      ) {
        storage.removeItem(key);
        return;
      }
      const saved = parsed as PersistedState;
      let next = state;
      const accepted: DomainEvent[] = [];
      for (const candidate of saved.events) {
        if (!isDomainEvent(candidate)) continue;
        const result = reduceDomainState(next, candidate);
        if (result.status === "applied") {
          next = result.state;
          accepted.push(candidate);
        }
      }
      state = next;
      events = accepted;
      seq = accepted.length + 1;
      if (saved.clockNow > clock.now()) clock.set(saved.clockNow);
    } catch {
      try {
        storage.removeItem(key);
      } catch {
        /* nothing more to do */
      }
    }
  }

  /** Lazy so nothing reads storage during server rendering or module evaluation. */
  function ensureInitialised() {
    if (initialised) return;
    initialised = true;
    load();
  }

  const notify = () => listeners.forEach((l) => l());

  function apply(event: DomainEvent): DispatchResult {
    ensureInitialised();
    const result = reduceDomainState(state, event);
    if (result.status === "rejected") return { status: "rejected", event, rejection: result.rejection };
    state = result.state;
    events = [...events, event];
    persist();
    notify();
    return { status: "applied", event, state };
  }

  return {
    clock,
    subscribe(listener) {
      ensureInitialised();
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot() {
      ensureInitialised();
      return state;
    },
    getServerSnapshot: () => seed(),
    dispatch(input) {
      ensureInitialised();
      const id = `${prefix}${seq++}`;
      return apply({ causedBy: null, ...input, id, at: clock.now() } as DomainEvent);
    },
    dispatchEvent: apply,
    reset() {
      initialised = true;
      state = seed();
      events = [];
      seq = 1;
      clock.set(state.seededAt);
      try {
        resolveStorage()?.removeItem(key);
      } catch {
        /* ignore */
      }
      notify();
    },
    getEvents: () => events,
  };
}

/** The store shared by every module in this browser tab. */
export const demoStore: DemoStore = createDemoStore();

export function useDomainState(): DomainState {
  return useSyncExternalStore(demoStore.subscribe, demoStore.getSnapshot, demoStore.getServerSnapshot);
}

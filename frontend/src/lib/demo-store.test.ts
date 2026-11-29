import { beforeEach, describe, expect, it, vi } from "vitest";
import { fixtureState, T0 } from "@/domain/test-fixtures";
import { createMockClock } from "./mock-clock";
import { DEMO_STORAGE_KEY, createDemoStore, type StorageLike } from "./demo-store";
import { createSeedState, DOMAIN_SEED_NOW } from "@/services/mocks/mock-domain-state";

function memoryStorage(initial: Record<string, string> = {}): StorageLike & { data: Record<string, string> } {
  const data = { ...initial };
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => void (data[k] = v),
    removeItem: (k) => void delete data[k],
  };
}

let nowMs = 0;
const makeClock = () => createMockClock({ start: T0, source: () => nowMs });
const makeStore = (storage: StorageLike | null = memoryStorage()) =>
  createDemoStore({ seed: fixtureState, storage, clock: makeClock() });

const approve = (id = "AP-1") => ({ type: "approval.decided" as const, entityId: id, payload: { decision: "approve" as const } });

beforeEach(() => {
  nowMs = 1_000_000;
});

describe("real seed", () => {
  it("builds from the existing mock datasets", () => {
    const s = createSeedState();
    expect(s.seededAt).toBe(DOMAIN_SEED_NOW);
    expect(Object.keys(s.approvals).length).toBeGreaterThan(0);
    expect(Object.keys(s.shipments).length).toBeGreaterThan(0);
    expect(Object.keys(s.drivers)).toContain("DRV-1042");
    expect(Object.keys(s.facilities)).not.toContain("all");
    expect(Object.values(s.approvals).some((a) => a.status === "pending")).toBe(true);
    expect(createSeedState()).toBe(s); // shared instance
  });
});

describe("dispatch and subscriptions", () => {
  it("keeps the snapshot stable until an event is accepted", () => {
    const store = makeStore();
    const a = store.getSnapshot();
    expect(store.getSnapshot()).toBe(a);
    expect(store.dispatch(approve()).status).toBe("applied");
    const b = store.getSnapshot();
    expect(b).not.toBe(a);
    expect(store.getSnapshot()).toBe(b);
  });

  it("notifies subscribers only on accepted changes and supports unsubscribe", () => {
    const store = makeStore();
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    store.dispatch(approve());
    expect(listener).toHaveBeenCalledTimes(1);
    const rejected = store.dispatch(approve()); // already approved
    expect(rejected.status).toBe("rejected");
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    store.dispatch(approve("AP-2"));
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("assigns unique IDs and stamps events from the shared clock", () => {
    const store = makeStore();
    const first = store.dispatch(approve());
    nowMs += 5 * 60_000;
    const second = store.dispatch({ type: "shipment.eta.updated", entityId: "SH-1", payload: { eta: "2026-11-23T20:00:00", reason: "x" } });
    expect(first.event.id).toBe("evt-1");
    expect(second.event.id).toBe("evt-2");
    expect(first.event.at).toBe(T0);
    expect(second.event.at).toBe("2026-11-23T12:05:00");
  });

  it("links causes and rejects duplicate pre-built events", () => {
    const store = makeStore();
    const root = store.dispatch(approve());
    const child = store.dispatch({ type: "exception.updated", entityId: "EX-1", causedBy: root.event.id, payload: { status: "resolved" } });
    expect(child.status).toBe("applied");
    expect(child.event.causedBy).toBe("evt-1");
    const dup = store.dispatchEvent(root.event);
    expect(dup.status === "rejected" && dup.rejection.code).toBe("duplicate-event");
  });
});

describe("persistence", () => {
  it("restores accepted events and the clock in a new store (page reload)", () => {
    const storage = memoryStorage();
    const first = makeStore(storage);
    nowMs += 7 * 60_000;
    first.dispatch(approve());
    first.dispatch(approve()); // rejected, must not be persisted
    expect(JSON.parse(storage.data[DEMO_STORAGE_KEY]).version).toBe(1);

    const reloaded = makeStore(storage);
    expect(reloaded.getSnapshot().approvals["AP-1"]).toMatchObject({ status: "approved", decidedAt: "2026-11-23T12:07:00" });
    expect(reloaded.getEvents()).toHaveLength(1);
    expect(reloaded.clock.now()).toBe("2026-11-23T12:07:00");
    expect(reloaded.dispatch({ type: "shipment.eta.updated", entityId: "SH-1", payload: { eta: "2026-11-23T21:00:00", reason: "x" } }).event.id).toBe("evt-2");
  });

  it.each([
    ["not json", "{oops"],
    ["wrong version", JSON.stringify({ version: 99, clockNow: T0, events: [] })],
    ["wrong shape", JSON.stringify({ version: 1, clockNow: 5, events: "x" })],
    ["null", "null"],
  ])("falls back to the seed and clears storage for %s", (_name, raw) => {
    const storage = memoryStorage({ [DEMO_STORAGE_KEY]: raw });
    const store = makeStore(storage);
    expect(store.getSnapshot()).toEqual(fixtureState());
    expect(storage.data[DEMO_STORAGE_KEY]).toBeUndefined();
  });

  it("skips malformed or no-longer-valid persisted events but keeps the good ones", () => {
    const good = { id: "evt-1", type: "approval.decided", entityId: "AP-1", causedBy: null, at: T0, payload: { decision: "approve" } };
    const stale = { id: "evt-2", type: "approval.decided", entityId: "AP-1", causedBy: null, at: T0, payload: { decision: "approve" } };
    const junk = { id: "evt-3", type: "made.up", entityId: "x" };
    const storage = memoryStorage({ [DEMO_STORAGE_KEY]: JSON.stringify({ version: 1, clockNow: T0, events: [good, stale, junk, 42, null] }) });
    const store = makeStore(storage);
    expect(store.getSnapshot().approvals["AP-1"].status).toBe("approved");
    expect(store.getEvents()).toHaveLength(1);
  });

  it("works when storage is unavailable or throws", () => {
    const noStorage = makeStore(null);
    expect(noStorage.dispatch(approve()).status).toBe("applied");

    const broken: StorageLike = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("quota");
      },
      removeItem: () => {
        throw new Error("denied");
      },
    };
    const store = makeStore(broken);
    expect(store.getSnapshot()).toEqual(fixtureState());
    expect(store.dispatch(approve()).status).toBe("applied");
    expect(() => store.reset()).not.toThrow();
  });

  it("does not read window or storage on the server", () => {
    expect(typeof window).toBe("undefined");
    const store = createDemoStore({ seed: fixtureState }); // default storage resolver, no window
    expect(store.getServerSnapshot()).toEqual(fixtureState());
    expect(store.dispatch(approve()).status).toBe("applied");
  });
});

describe("reset", () => {
  it("restores the seed, clears persisted events, rewinds the clock and notifies", () => {
    const storage = memoryStorage();
    const store = makeStore(storage);
    nowMs += 30 * 60_000;
    store.dispatch(approve());
    const listener = vi.fn();
    store.subscribe(listener);

    store.reset();
    expect(store.getSnapshot()).toEqual(fixtureState());
    expect(store.getEvents()).toEqual([]);
    expect(storage.data[DEMO_STORAGE_KEY]).toBeUndefined();
    expect(store.clock.now()).toBe(T0);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(makeStore(storage).getSnapshot()).toEqual(fixtureState());

    // Decisions can be made again after reset, with IDs restarting.
    expect(store.dispatch(approve()).event.id).toBe("evt-1");
  });
});

describe("shared mock clock", () => {
  it("is the only time source: advancing it moves every later event", () => {
    const store = makeStore();
    store.clock.advance(90);
    const r = store.dispatch(approve());
    expect(r.event.at).toBe("2026-11-23T13:30:00");
    expect(store.getSnapshot().approvals["AP-1"].decidedAt).toBe("2026-11-23T13:30:00");
  });
});

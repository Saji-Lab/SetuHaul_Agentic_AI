import { beforeEach, describe, expect, it } from "vitest";
import { fixtureState, T0 } from "@/domain/test-fixtures";
import { createMockClock } from "./mock-clock";
import { createDemoStore, type StorageLike } from "./demo-store";
import * as driverSessionModule from "./driver-session";
import { createDriverSession } from "./driver-session";
import { liveCarrierDrivers, liveCarrierShipments, liveDetail, liveInbound, liveSummary } from "./live-shipments";
import { EMPTY_CHAT_FLOW, type ChatEffect } from "@/types/driver";
import { createSeedState } from "@/services/mocks/mock-domain-state";
import { carrierDrivers, carrierShipments } from "@/services/mocks/mock-carrier";
import { driverAssignments } from "@/services/mocks/mock-driver";
import { findShipmentDetail, inboundShipments } from "@/services/mocks/mock-shipment-ops";

function memoryStorage(): StorageLike & { data: Record<string, string> } {
  const data: Record<string, string> = {};
  return {
    data,
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => void (data[k] = v),
    removeItem: (k) => void delete data[k],
  };
}

let nowMs = 0;
function setup(opts: { real?: boolean; storage?: ReturnType<typeof memoryStorage> } = {}) {
  const storage = opts.storage ?? memoryStorage();
  const clock = createMockClock({ start: T0, source: () => nowMs });
  const store = createDemoStore({ ...(opts.real ? {} : { seed: fixtureState }), storage, clock });
  const session = createDriverSession({ store, storage });
  return { storage, store, session, driver: session.api };
}

beforeEach(() => {
  nowMs = 1_000_000;
});

describe("compatibility exports", () => {
  it("keeps the original public API", () => {
    expect(typeof driverSessionModule.useDriverSession).toBe("function");
    expect(typeof driverSessionModule.useSessionReady).toBe("function");
    expect(driverSessionModule.mockNow()).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/);
    for (const name of ["signIn", "signOut", "advanceStage", "updateEta", "reportException", "applyChatEffect", "get", "chatPush", "chatResolveProposal", "chatClear"] as const) {
      expect(typeof driverSessionModule.driverSession[name]).toBe("function");
    }
  });

  it("exposes the combined snapshot shape consumers rely on", () => {
    const { driver } = setup();
    const s = driver.get();
    expect(Object.keys(s).sort()).toEqual(
      ["activity", "baseNow", "chatFlow", "chatMessages", "etas", "exceptions", "seq", "signedIn", "stageTimes", "stages", "statuses"],
    );
    expect(s.stages["SH-1"]).toBe("in-transit");
    expect(s.etas["SH-1"]).toBe("2026-11-23T16:00:00");
    expect(driver.get()).toBe(s); // stable between changes
  });

  it("signs in and out without touching shared shipment data", () => {
    const { driver, store } = setup();
    driver.advanceStage("SH-1", "in-transit", "arrived-destination");
    driver.signIn(T0);
    expect(driver.get()).toMatchObject({ signedIn: true, baseNow: T0 });
    driver.signOut();
    expect(driver.get().signedIn).toBe(false);
    expect(store.getSnapshot().shipments["SH-1"].milestone).toBe("arrived-destination");
  });
});

describe("milestones", () => {
  it("dispatches shipment.milestone.advanced with the shared clock's time", () => {
    const { driver, store } = setup();
    nowMs += 4 * 60_000;
    expect(driver.advanceStage("SH-1", "in-transit", "arrived-destination")).toBeNull();
    const [event] = store.getEvents();
    expect(event).toMatchObject({
      type: "shipment.milestone.advanced",
      entityId: "SH-1",
      causedBy: null,
      at: "2026-11-23T12:04:00",
      payload: { from: "in-transit", to: "arrived-destination" },
    });
    expect(store.getSnapshot().shipments["SH-1"].milestone).toBe("arrived-destination");
    expect(driver.get().stageTimes["SH-1"]?.["arrived-destination"]).toBe("2026-11-23T12:04:00");
  });

  it("rejects out-of-order and stale transitions without dispatching", () => {
    const { driver, store } = setup();
    expect(driver.advanceStage("SH-1", "in-transit", "delivery-completed")).toBe("That step cannot be confirmed yet. Complete the earlier steps first.");
    expect(driver.advanceStage("SH-1", "assigned", "arrived-pickup")).toBe("This shipment has already moved on. Refresh the page.");
    expect(store.getEvents()).toHaveLength(0);
    expect(driver.advanceStage("SH-1", "in-transit", "arrived-destination")).toBeNull();
    // A second tab/page still showing the old stage is told it is stale.
    expect(driver.advanceStage("SH-1", "in-transit", "arrived-destination")).toBe("This shipment has already moved on. Refresh the page.");
  });

  it("delivering finalises the shipment and a delivered shipment cannot be advanced", () => {
    const { driver, store } = setup();
    expect(driver.advanceStage("SH-4", "arrived-destination", "delivery-completed")).toBeNull();
    expect(driver.get().statuses["SH-4"]).toBe("delivered");
    expect(driver.advanceStage("SH-4", "delivery-completed", "delivery-completed")).toMatch(/cannot be confirmed/);
    expect(driver.advanceStage("SH-2", "delivery-completed", "delivery-completed")).toMatch(/cannot be confirmed/);
    // Even bypassing the facade, the reducer refuses.
    const raw = store.dispatch({ type: "shipment.milestone.advanced", entityId: "SH-2", payload: { from: "delivery-completed", to: "assigned" } });
    expect(raw.status === "rejected" && raw.rejection.code).toBe("entity-immutable");
  });
});

describe("ETA", () => {
  it("updates the canonical shipment record, status and activity", () => {
    const { driver, store } = setup();
    expect(driver.updateEta("SH-1", "2026-11-23T17:30:00", "Traffic", "I-94 closed")).toBeNull();
    expect(store.getEvents()[0]).toMatchObject({
      type: "shipment.eta.updated",
      entityId: "SH-1",
      payload: { eta: "2026-11-23T17:30:00", reason: "Traffic", comment: "I-94 closed" },
    });
    expect(store.getSnapshot().shipments["SH-1"]).toMatchObject({ eta: "2026-11-23T17:30:00", status: "delayed" });
    expect(driver.get().etas["SH-1"]).toBe("2026-11-23T17:30:00");
    expect(driver.get().activity[0]).toMatchObject({ kind: "eta-update", message: "ETA changed to 2026-11-23 17:30: Traffic (I-94 closed)", simulated: true });
  });

  it("clears a delay when the ETA recovers to within 15 minutes of plan", () => {
    const { driver, store } = setup();
    driver.updateEta("SH-1", "2026-11-23T17:30:00", "Traffic", "");
    driver.updateEta("SH-1", "2026-11-23T15:10:00", "Other", "");
    expect(store.getSnapshot().shipments["SH-1"].status).toBe("in-transit");
  });

  it("rejects past, unchanged, malformed and delivered-shipment ETAs", () => {
    const { driver, store } = setup();
    expect(driver.updateEta("SH-1", "2026-11-23T11:00:00", "Traffic", "")).toBe("The new ETA can't be in the past.");
    expect(driver.updateEta("SH-1", "2026-11-23T16:00:00", "Traffic", "")).toMatch(/already has this ETA/);
    expect(store.getSnapshot().shipments["SH-1"].eta).toBe("2026-11-23T16:00:00");
    expect(driver.updateEta("SH-2", "2026-11-24T10:00:00", "Other", "")).toMatch(/delivered/);
    expect(store.getEvents()).toHaveLength(0);
  });

  it("rejects a malformed ETA", () => {
    const { driver } = setup();
    expect(driver.updateEta("SH-1", "2026-13-99", "Traffic", "")).toMatch(/timestamp/);
  });
});

describe("driver availability", () => {
  it("updates the canonical driver record and rejects invalid changes", () => {
    const { driver, store } = setup();
    expect(driver.setAvailability("DRV-1", "on-break")).toBeNull();
    expect(store.getSnapshot().drivers["DRV-1"].availability).toBe("on-break");
    expect(store.getEvents()[0]).toMatchObject({ type: "driver.availability.changed", entityId: "DRV-1", payload: { availability: "on-break" } });
    expect(driver.setAvailability("DRV-1", "on-break")).toMatch(/already/);
    expect(driver.setAvailability("DRV-2", "available")).toMatch(/no driving hours/);
    expect(driver.setAvailability("DRV-404", "available")).toMatch(/does not exist/);
  });
});

describe("exceptions, chat and the shared activity stream", () => {
  const input = { shipmentId: "SH-1", category: "traffic-delay" as const, description: "Crash ahead", location: "I-94", delayMinutes: 60, revisedEta: "2026-11-23T17:00:00", notes: "" };

  it("records an exception and its ETA as causally linked events in one stream", () => {
    const { driver, store } = setup();
    nowMs += 2 * 60_000;
    const record = driver.reportException(input, "form");
    expect(record).toMatchObject({ id: "EX-SIM-1001", reportedAt: "2026-11-23T12:02:00", source: "form", simulated: true });
    const [first, second] = store.getEvents();
    expect(first.type).toBe("driver.exception.reported");
    expect(second).toMatchObject({ type: "shipment.eta.updated", causedBy: first.id, payload: { eta: "2026-11-23T17:00:00" } });
    const snap = driver.get();
    expect(snap.exceptions.map((e) => e.id)).toEqual(["EX-SIM-1001"]);
    // The ETA caused by the exception is not listed as a separate driver activity line.
    expect(snap.activity.map((a) => a.kind)).toEqual(["exception"]);
    expect(snap.activity[0].message).toBe("Exception reported: Crash ahead");
    expect(snap.etas["SH-1"]).toBe("2026-11-23T17:00:00");
    expect(driver.reportException(input, "form").id).toBe("EX-SIM-1002");
  });

  it("applies a confirmed chat effect through the same stream", () => {
    const { driver, store } = setup();
    const effect: ChatEffect = { shipmentId: "SH-1", exception: null, newEta: "2026-11-23T16:45:00", activityMessage: "ETA updated via simulated chat" };
    expect(driver.applyChatEffect(effect)).toBeNull();
    const [note, eta] = store.getEvents();
    expect(note).toMatchObject({ type: "driver.activity.logged", payload: { kind: "chat", message: "ETA updated via simulated chat" } });
    expect(eta).toMatchObject({ type: "shipment.eta.updated", causedBy: note.id });
    expect(driver.get().activity.map((a) => [a.kind, a.message])).toEqual([["chat", "ETA updated via simulated chat"]]);
    expect(driver.get().etas["SH-1"]).toBe("2026-11-23T16:45:00");
  });

  it("uses event IDs and clock times for activity, and stays idempotent on duplicates", () => {
    const { driver, store } = setup();
    nowMs += 3 * 60_000;
    driver.advanceStage("SH-1", "in-transit", "arrived-destination");
    const [event] = store.getEvents();
    const entry = driver.get().activity[0];
    expect(entry).toMatchObject({ id: event.id, at: "2026-11-23T12:03:00", kind: "milestone", message: "Arrived at destination (simulated update)" });
    expect(store.getSnapshot().activity[0].event).toBe(event);

    const again = store.dispatchEvent(event);
    expect(again.status === "rejected" && again.rejection.code).toBe("duplicate-event");
    expect(store.getSnapshot().activity).toHaveLength(1);
    expect(driver.get().activity).toHaveLength(1);
  });

  it("keeps chat messages with shared-clock timestamps", () => {
    const { driver } = setup();
    nowMs += 60_000;
    driver.chatPush([{ role: "driver", text: "hi" } as never], EMPTY_CHAT_FLOW);
    expect(driver.get().chatMessages[0]).toMatchObject({ id: "msg-1", at: "2026-11-23T12:01:00" });
    driver.chatClear();
    expect(driver.get().chatMessages).toEqual([]);
  });
});

describe("persistence across reload", () => {
  it("restores shipment, activity, sign-in and chat state in the same tab", () => {
    const storage = memoryStorage();
    const first = setup({ storage });
    first.driver.signIn(T0);
    first.driver.advanceStage("SH-1", "in-transit", "arrived-destination");
    first.driver.updateEta("SH-3", "2026-11-24T10:30:00", "Traffic", "");
    first.driver.chatPush([{ role: "driver", text: "hello" } as never], EMPTY_CHAT_FLOW);

    const second = setup({ storage });
    const s = second.driver.get();
    expect(s.signedIn).toBe(true);
    expect(s.stages["SH-1"]).toBe("arrived-destination");
    expect(s.etas["SH-3"]).toBe("2026-11-24T10:30:00");
    expect(s.activity.map((a) => a.kind).sort()).toEqual(["eta-update", "milestone"]);
    expect(s.chatMessages).toHaveLength(1);
  });

  it("drops the legacy driver-state key and ignores malformed local state", () => {
    const storage = memoryStorage();
    storage.data["setuhaul.driver-demo.v1"] = JSON.stringify({ signedIn: true, stages: { "SH-1": "delivery-completed" } });
    storage.data["setuhaul.driver-session.v2"] = "{broken";
    const { driver, store } = setup({ storage });
    expect(driver.get().signedIn).toBe(false);
    expect(storage.data["setuhaul.driver-demo.v1"]).toBeUndefined();
    expect(store.getSnapshot().shipments["SH-1"].milestone).toBe("in-transit");
  });
});

describe("cross-module visibility (real mock data)", () => {
  const assignment = driverAssignments.find((a) => a.initialStage === "in-transit" && inboundShipments.some((i) => i.shipment.id === a.id))!;
  const id = assignment.id;

  it("shows a driver arrival in Operations detail, inbound board and Carrier views", () => {
    const { driver, store } = setup({ real: true });
    expect(driver.advanceStage(id, "in-transit", "arrived-destination")).toBeNull();
    const state = store.getSnapshot();
    const seed = createSeedState();

    const inbound = liveInbound(inboundShipments, state).find((i) => i.shipment.id === id)!;
    expect(inbound).toMatchObject({ stage: "arrived", note: "Driver confirmed arrival at destination." });

    const detail = liveDetail(findShipmentDetail(id)!, state, seed);
    expect(detail.operationalStatus).toMatch(/Driver confirmed arrival/);
    expect(detail.milestones.find((m) => m.id === "arrival")?.state).toBe("completed");
  });

  it("shows ETA changes everywhere and removes delivered shipments from the inbound board", () => {
    const { driver, store } = setup({ real: true });
    const revised = "2026-11-25T09:00:00";
    expect(driver.updateEta(id, revised, "Weather", "")).toBeNull();
    let state = store.getSnapshot();
    expect(liveSummary(findShipmentDetail(id)!, state)).toMatchObject({ eta: revised, status: "delayed" });
    const carrier = liveCarrierShipments(carrierShipments, state).find((s) => s.id === id)!;
    expect(carrier).toMatchObject({ eta: revised, status: "delayed" });
    expect(carrier.delayMinutes).toBeGreaterThan(15);
    expect(liveDetail(findShipmentDetail(id)!, state, createSeedState()).etaHistory.at(-1)).toMatchObject({ eta: revised, reason: "Weather" });

    for (const [from, to] of [["in-transit", "arrived-destination"], ["arrived-destination", "delivery-completed"]] as const) {
      expect(driver.advanceStage(id, from, to)).toBeNull();
    }
    state = store.getSnapshot();
    expect(liveInbound(inboundShipments, state).some((i) => i.shipment.id === id)).toBe(false);
    expect(liveCarrierShipments(carrierShipments, state).find((s) => s.id === id)?.status).toBe("delivered");
  });

  it("derives Carrier availability from the shared driver record", () => {
    const { driver, store } = setup({ real: true });
    const before = carrierDrivers.find((d) => d.id === "DRV-1042")!;
    expect(before.availability).toBe("on-route");
    expect(driver.setAvailability("DRV-1042", "on-break")).toBeNull();
    const live = liveCarrierDrivers(carrierDrivers, store.getSnapshot()).find((d) => d.id === "DRV-1042")!;
    expect(live.availability).toBe("on-break");
    // Untouched state returns the original objects.
    expect(liveCarrierDrivers(carrierDrivers, createSeedState())).toEqual(carrierDrivers);
  });
});

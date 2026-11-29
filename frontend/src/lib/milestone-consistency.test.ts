// SH-48129 starts at "pickup completed" in the shared store. Driver, Operations and Carrier must all
// read that one record. Uses the real mock-data seed, not the fixture.
import { describe, expect, it } from "vitest";
import type { MilestoneStage } from "@/types/driver";
import { createSeedState } from "@/services/mocks/mock-domain-state";
import { carrierShipments } from "@/services/mocks/mock-carrier";
import { driverAssignments } from "@/services/mocks/mock-driver";
import { findShipmentDetail } from "@/services/mocks/mock-shipment-ops";
import { createDemoStore, type StorageLike } from "./demo-store";
import { createDriverSession } from "./driver-session";
import { liveCarrierShipments, liveDetail } from "./live-shipments";

const ID = "SH-48129";
const OTHER = "SH-48213";

function memoryStorage(): StorageLike {
  const data: Record<string, string> = {};
  return {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => void (data[k] = v),
    removeItem: (k) => void delete data[k],
  };
}

function setup(storage: StorageLike = memoryStorage()) {
  const store = createDemoStore({ storage });
  const driver = createDriverSession({ store, storage });
  return { storage, store, driver };
}

const advance = (store: ReturnType<typeof createDemoStore>, id: string, from: MilestoneStage, to: MilestoneStage) =>
  store.dispatch({ type: "shipment.milestone.advanced", entityId: id, payload: { from, to } });

/** What each portal says about a shipment, read through its own selector. */
function views(store: ReturnType<typeof createDemoStore>, driver: ReturnType<typeof setup>["driver"], id: string) {
  const state = store.getSnapshot();
  const detail = liveDetail(findShipmentDetail(id)!, state, createSeedState());
  const carrier = liveCarrierShipments(carrierShipments, state).find((s) => s.id === id)!;
  return {
    driverStage: driver.api.get().stages[id],
    domainStage: state.shipments[id].milestone,
    opsCurrent: detail.milestones.find((m) => m.state === "current")?.label,
    opsDetail: detail,
    carrier,
    domain: state.shipments[id],
  };
}

describe("SH-48129 canonical initial milestone", () => {
  it("is seeded exactly once, as pickup-completed", () => {
    expect(driverAssignments.filter((a) => a.id === ID)).toHaveLength(1);
    expect(createSeedState().shipments[ID].milestone).toBe("pickup-completed");
  });

  it("is what Driver, Operations and Carrier all report at the start", () => {
    const { store, driver } = setup();
    const v = views(store, driver, ID);
    expect(v.driverStage).toBe("pickup-completed");
    expect(v.domainStage).toBe("pickup-completed");
    // Operations: "Picked up" is the current step, and the truck has not departed yet.
    expect(v.opsCurrent).toBe("Picked up");
    expect(v.opsDetail.milestones.find((m) => m.id === "pickup")?.note).toMatch(/not yet departed/i);
    expect(v.opsDetail.milestones.find((m) => m.id === "transit")?.state).toBe("upcoming");
    // Carrier carries no milestone field; it overlays the same record's status and ETA.
    expect(v.carrier).toMatchObject({ status: v.domain.status, eta: v.domain.eta });
  });

  it("does not change shipments that were already consistent", () => {
    const { store, driver } = setup();
    const v = views(store, driver, OTHER);
    expect(v.driverStage).toBe("in-transit");
    expect(v.opsCurrent).toBe("In transit");
    const base = findShipmentDetail(OTHER)!;
    expect(liveDetail(base, store.getSnapshot(), createSeedState())).toBe(base);
  });
});

describe("a permitted milestone update", () => {
  it("changes the canonical record and every portal reads the change", () => {
    const { store, driver } = setup();
    expect(advance(store, ID, "pickup-completed", "in-transit").status).toBe("applied");
    const v = views(store, driver, ID);
    expect(v.domain.milestone).toBe("in-transit");
    expect(v.driverStage).toBe("in-transit");
    expect(v.opsCurrent).toBe("In transit");
    expect(v.opsDetail.operationalStatus).toMatch(/Latest driver update: In transit\./);
    expect(v.carrier).toMatchObject({ status: v.domain.status, eta: v.domain.eta });
  });

  it("still rejects skipped and out-of-date transitions, leaving the record alone", () => {
    const { store } = setup();
    const before = store.getSnapshot().shipments[ID];
    expect(advance(store, ID, "pickup-completed", "arrived-destination").status).toBe("rejected");
    expect(advance(store, ID, "in-transit", "arrived-destination").status).toBe("rejected");
    expect(store.getSnapshot().shipments[ID]).toBe(before);
  });
});

describe("reload persistence", () => {
  it("replays the update from storage and every portal still agrees", () => {
    const storage = memoryStorage();
    const first = setup(storage);
    advance(first.store, ID, "pickup-completed", "in-transit");

    const reloaded = setup(storage); // a new store and session over the same storage
    const v = views(reloaded.store, reloaded.driver, ID);
    expect(v.domainStage).toBe("in-transit");
    expect(v.driverStage).toBe("in-transit");
    expect(v.opsCurrent).toBe("In transit");
  });

  it("an untouched session still starts from pickup-completed after reload", () => {
    const storage = memoryStorage();
    setup(storage);
    const v = views(setup(storage).store, setup(storage).driver, ID);
    expect(v.domainStage).toBe("pickup-completed");
    expect(v.opsCurrent).toBe("Picked up");
  });
});

describe("delivered shipment protection", () => {
  it("delivers through the allowed steps, then freezes the shipment in all portals", () => {
    const { store, driver } = setup();
    advance(store, ID, "pickup-completed", "in-transit");
    advance(store, ID, "in-transit", "arrived-destination");
    expect(advance(store, ID, "arrived-destination", "delivery-completed").status).toBe("applied");

    const v = views(store, driver, ID);
    expect(v.driverStage).toBe("delivery-completed");
    expect(v.domain.status).toBe("delivered");
    expect(v.carrier.status).toBe("delivered");
    expect(v.opsDetail.milestones.every((m) => m.state === "completed")).toBe(true);

    const frozen = store.getSnapshot().shipments[ID];
    const again = advance(store, ID, "delivery-completed", "assigned");
    const eta = store.dispatch({ type: "shipment.eta.updated", entityId: ID, payload: { eta: "2026-11-23T22:00:00", reason: "x" } });
    expect(again.status).toBe("rejected");
    expect(eta.status).toBe("rejected");
    expect(store.getSnapshot().shipments[ID]).toBe(frozen);
  });

  it("never shows the pre-departure step for a delivered shipment", () => {
    const { store } = setup();
    advance(store, ID, "pickup-completed", "in-transit");
    advance(store, ID, "in-transit", "arrived-destination");
    advance(store, ID, "arrived-destination", "delivery-completed");
    const detail = liveDetail(findShipmentDetail(ID)!, store.getSnapshot(), createSeedState());
    expect(detail.milestones.find((m) => m.id === "pickup")?.note).toBeUndefined();
  });
});

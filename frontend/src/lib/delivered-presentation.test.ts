// A delivered shipment has no pending ETA and is not "running late" in any portal. It shows when it
// arrived, and keeps its last estimate as labelled history. Renders the real presentational
// components against the real mock seed.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { MilestoneStage } from "@/types/driver";
import { DeliveredArrival } from "@/components/delivered-arrival";
import { ShipmentCard } from "@/components/driver/shipment-card";
import { ShipmentOverview } from "@/components/operations/shipment-detail-panels";
import { createSeedState } from "@/services/mocks/mock-domain-state";
import { carrierShipments } from "@/services/mocks/mock-carrier";
import { findShipmentDetail } from "@/services/mocks/mock-shipment-ops";
import { createDemoStore, type StorageLike } from "./demo-store";
import { loadDriverBootstrap } from "./driver-data";
import { createDriverSession } from "./driver-session";
import { findActiveShipment, isDelayed, resolveShipments } from "./driver-shipments";
import { liveCarrierDashboard, liveCarrierShipments, liveDetail } from "./live-shipments";
import { carrierService } from "@/services/carrier";
import { formatDateTime } from "./format";

const ID = "SH-48129"; // delayed, ETA 15:30 against a 13:00 plan
const OPEN = "SH-48213";

function memoryStorage(): StorageLike {
  const data: Record<string, string> = {};
  return {
    getItem: (k) => (k in data ? data[k] : null),
    setItem: (k, v) => void (data[k] = v),
    removeItem: (k) => void delete data[k],
  };
}

async function deliveredWorld(finish = true) {
  const storage = memoryStorage();
  const store = createDemoStore({ storage });
  const driver = createDriverSession({ store, storage });
  const steps: [MilestoneStage, MilestoneStage][] = [
    ["pickup-completed", "in-transit"],
    ["in-transit", "arrived-destination"],
    ["arrived-destination", "delivery-completed"],
  ];
  for (const [from, to] of finish ? steps : steps.slice(0, 1)) {
    store.dispatch({ type: "shipment.milestone.advanced", entityId: ID, payload: { from, to } });
  }
  const data = await loadDriverBootstrap();
  const s = driver.api.get();
  const views = resolveShipments(data, { stages: s.stages, stageTimes: s.stageTimes, etas: s.etas, statuses: s.statuses, activity: s.activity, exceptions: s.exceptions });
  const state = store.getSnapshot();
  return { store, driver, views, state, record: state.shipments[ID] };
}

const html = (el: Parameters<typeof renderToStaticMarkup>[0]) => renderToStaticMarkup(el);

describe("delivered shipment: Driver", () => {
  it("shows the delivery time and the last ETA as history, not a late ETA", async () => {
    const { views, record } = await deliveredWorld();
    const view = views.find((v) => v.id === ID)!;
    const out = html(createElement(ShipmentCard, { shipment: view }));
    expect(out).toContain(formatDateTime(record.actualEta!));
    expect(out).toContain("Last ETA before delivery");
    expect(out).toContain(formatDateTime(record.eta)); // history is kept, and labelled
    expect(out).not.toMatch(/>ETA</); // no "ETA" label on a delivered shipment
    expect(out).toContain("Delivered");
  });

  it("is not counted as delayed or as the active shipment", async () => {
    const { views } = await deliveredWorld();
    const view = views.find((v) => v.id === ID)!;
    expect(view.status).toBe("delivered");
    expect(isDelayed(view)).toBe(false);
    expect(findActiveShipment(views)?.id).not.toBe(ID);
  });

  it("still shows an open shipment's ETA as before", async () => {
    const { views } = await deliveredWorld();
    const view = views.find((v) => v.id === OPEN)!;
    const out = html(createElement(ShipmentCard, { shipment: view }));
    expect(out).toMatch(/>ETA</);
    expect(out).toContain(formatDateTime(view.eta));
    expect(out).not.toContain("Last ETA before delivery");
  });

  it("an open but delayed shipment is still presented as delayed", async () => {
    const { views } = await deliveredWorld(false);
    const view = views.find((v) => v.id === ID)!;
    expect(isDelayed(view)).toBe(true);
    expect(html(createElement(ShipmentCard, { shipment: view }))).toMatch(/>ETA</);
  });
});

describe("delivered shipment: Operations", () => {
  it("shows no current ETA, the actual arrival, and keeps the ETA history", async () => {
    const { state, record } = await deliveredWorld();
    const base = findShipmentDetail(ID)!;
    const detail = liveDetail(base, state, createSeedState());
    const out = html(createElement(ShipmentOverview, { shipment: detail }));
    expect(out).toContain("None, shipment delivered");
    expect(out).toContain(formatDateTime(record.actualEta!));
    expect(out).not.toContain("later than plan");
    expect(detail.etaHistory.length).toBeGreaterThanOrEqual(base.etaHistory.length);
    expect(detail.etaHistory.map((e) => e.eta)).toContain(record.eta);
  });

  it("says so when a delivered shipment has no recorded arrival", () => {
    const base = findShipmentDetail("SH-48172")!; // seeded as delivered
    const out = html(createElement(ShipmentOverview, { shipment: { ...base, actualEta: null } }));
    expect(out).toContain("Not recorded");
    expect(out).not.toContain("Not yet available");
  });

  it("open shipments keep their current ETA", () => {
    const out = html(createElement(ShipmentOverview, { shipment: findShipmentDetail(OPEN)! }));
    expect(out).toContain(formatDateTime(findShipmentDetail(OPEN)!.eta));
    expect(out).not.toContain("None, shipment delivered");
  });
});

describe("delivered shipment: Carrier", () => {
  it("carries the arrival time from the shared record and renders it without a delay", async () => {
    const { state, record } = await deliveredWorld();
    const row = liveCarrierShipments(carrierShipments, state).find((s) => s.id === ID)!;
    expect(row.status).toBe("delivered");
    expect(row.actualEta).toBe(record.actualEta);
    const out = html(createElement(DeliveredArrival, { deliveredAt: row.actualEta, lastEta: row.eta }));
    expect(out).toContain(formatDateTime(record.actualEta!));
    expect(out).toContain("Last ETA before delivery");
    expect(out).not.toContain("later than plan");
  });

  it("drops a delivered shipment from the delayed list and the delayed count", async () => {
    const { state } = await deliveredWorld();
    const dashboard = await carrierService.getDashboard();
    expect(dashboard.delayedShipments.map((s) => s.id)).toContain(ID);
    const live = liveCarrierDashboard(dashboard, state);
    expect(live.delayedShipments.map((s) => s.id)).not.toContain(ID);
  });

  it("leaves open shipments untouched (same objects)", async () => {
    const { state } = await deliveredWorld();
    const live = liveCarrierShipments(carrierShipments, state);
    const i = carrierShipments.findIndex((s) => s.id === OPEN);
    expect(live[i]).toBe(carrierShipments[i]);
  });
});

describe("one delivery time everywhere", () => {
  it("Driver, Operations and Carrier report the same arrival time", async () => {
    const { views, state, record } = await deliveredWorld();
    const driverAt = views.find((v) => v.id === ID)!.stageTimes["delivery-completed"];
    const opsAt = liveDetail(findShipmentDetail(ID)!, state, createSeedState()).actualEta;
    const carrierAt = liveCarrierShipments(carrierShipments, state).find((s) => s.id === ID)!.actualEta;
    expect(record.actualEta).toBeTruthy();
    expect(driverAt).toBe(record.actualEta);
    expect(opsAt).toBe(record.actualEta);
    expect(carrierAt).toBe(record.actualEta);
  });

  it("does not rewrite history: the last ETA and the event log are unchanged by delivery", async () => {
    const { store, record } = await deliveredWorld();
    expect(record.eta).toBe(createSeedState().shipments[ID].eta);
    expect(store.getEvents().map((e) => e.type)).toEqual(Array(3).fill("shipment.milestone.advanced"));
  });

  it("DeliveredArrival says so when the time was never recorded", () => {
    const out = html(createElement(DeliveredArrival, { deliveredAt: null, lastEta: "2026-11-23T15:30:00" }));
    expect(out).toContain("Time not recorded");
    expect(out).toContain("Last ETA before delivery");
  });
});

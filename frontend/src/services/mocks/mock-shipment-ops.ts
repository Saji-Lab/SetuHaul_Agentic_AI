// Illustrative mock data for the shipment list, shipment details and inbound views.
// Nothing here is live: the "present" in this dataset is fixed at MOCK_NOW.
// Records are derived from compact seeds so the detail data stays internally consistent.
import type {
  EtaRevision,
  InboundShipment,
  InboundStage,
  Shipment,
  ShipmentDetail,
  ShipmentMilestone,
  ShipmentSummary,
} from "@/types/operations";
import { diffMinutes, shiftTimestamp } from "@/lib/format";
import { approvals, exceptions, shipments as dashboardShipments } from "./mock-data";

/** The moment this mock dataset describes. Not the real clock. */
export const MOCK_NOW = "2026-11-23T12:00:00";

// Shipments that exist only in the list/inbound dataset (the dashboard keeps its own sample).
const extraShipments: Shipment[] = [
  { id: "SH-48162", origin: "Indianapolis, IN", destination: "Louisville, KY", carrier: "Keystone Transport", status: "in-transit", eta: "2026-11-23T11:20:00", exception: null },
  { id: "SH-48158", origin: "St. Louis, MO", destination: "Chicago, IL", carrier: "Prairie Haulage", status: "in-transit", eta: "2026-11-23T10:45:00", exception: null },
  { id: "SH-48151", origin: "Las Vegas, NV", destination: "Phoenix, AZ", carrier: "Pacific Haul Co.", status: "in-transit", eta: "2026-11-23T09:50:00", exception: { severity: "low", summary: "Dock door not yet assigned" } },
  { id: "SH-48137", origin: "Raleigh, NC", destination: "Charlotte, NC", carrier: "Southbound Carriers", status: "in-transit", eta: "2026-11-23T11:40:00", exception: null },
  { id: "SH-48129", origin: "Detroit, MI", destination: "Cleveland, OH", carrier: "Northline Freight", status: "delayed", eta: "2026-11-23T15:30:00", exception: { severity: "medium", summary: "Congestion at origin yard" } },
  { id: "SH-48122", origin: "Sacramento, CA", destination: "San Jose, CA", carrier: "Pacific Haul Co.", status: "scheduled", eta: "2026-11-24T11:00:00", exception: null },
  { id: "SH-48117", origin: "Savannah, GA", destination: "Jacksonville, FL", carrier: "Southbound Carriers", status: "scheduled", eta: "2026-11-24T15:45:00", exception: null },
  { id: "SH-48112", origin: "Tulsa, OK", destination: "Oklahoma City, OK", carrier: "Prairie Haulage", status: "in-transit", eta: "2026-11-23T17:10:00", exception: null },
  { id: "SH-48105", origin: "Austin, TX", destination: "San Antonio, TX", carrier: "Gulf Coast Transport", status: "delivered", eta: "2026-11-23T07:20:00", exception: null },
  { id: "SH-48101", origin: "Richmond, VA", destination: "Norfolk, VA", carrier: "Keystone Transport", status: "delivered", eta: "2026-11-23T06:10:00", exception: { severity: "low", summary: "Seal number mismatch (cleared)" } },
  { id: "SH-48098", origin: "El Paso, TX", destination: "Albuquerque, NM", carrier: "Summit Freight Lines", status: "scheduled", eta: "2026-11-25T10:00:00", exception: null },
  { id: "SH-48094", origin: "Syracuse, NY", destination: "Buffalo, NY", carrier: "Northline Freight", status: "in-transit", eta: "2026-11-23T20:05:00", exception: null },
  { id: "SH-48090", origin: "Boise, ID", destination: "Spokane, WA", carrier: "Cascade Freightways", status: "delayed", eta: "2026-11-24T05:30:00", exception: { severity: "medium", summary: "Chain restrictions on mountain pass" } },
  { id: "SH-48086", origin: "Minneapolis, MN", destination: "Milwaukee, WI", carrier: "Prairie Haulage", status: "in-transit", eta: "2026-11-23T22:40:00", exception: null },
];

/** Minutes the current ETA is later (+) or earlier (-) than the original plan. */
const slippageMinutes: Record<string, number> = {
  "SH-48207": 260,
  "SH-48184": 150,
  "SH-48172": -25,
  "SH-48148": 190,
  "SH-48133": 30,
  "SH-48129": 150,
  "SH-48105": 20,
  "SH-48101": 10,
  "SH-48090": 120,
  "SH-48198": 35,
  "SH-48169": 15,
};

/** Shipments already on site, or otherwise needing a specific inbound note. */
const onSite: Record<string, { stage: InboundStage; arrivedAt: string; note: string }> = {
  "SH-48162": { stage: "arrived", arrivedAt: "2026-11-23T11:05:00", note: "Checked in at gate; awaiting dock assignment." },
  "SH-48137": { stage: "arrived", arrivedAt: "2026-11-23T11:32:00", note: "Checked in at gate; paperwork under review." },
  "SH-48158": { stage: "awaiting-unloading", arrivedAt: "2026-11-23T10:38:00", note: "In yard, waiting for a free dock door." },
  "SH-48151": { stage: "awaiting-unloading", arrivedAt: "2026-11-23T09:44:00", note: "Docked; unloading crew not yet assigned." },
};

const delayNotes: Record<string, string> = {
  "SH-48207": "Weather delay on route; ETA revised later.",
  "SH-48184": "Driver hours-of-service limit; relief driver pending.",
  "SH-48148": "Temperature excursion on reefer unit; inspection required on arrival.",
  "SH-48129": "Held at origin yard; departure slipped.",
  "SH-48090": "Chain restrictions slowing the mountain pass.",
};

function toSummary(s: Shipment): ShipmentSummary {
  const slip = slippageMinutes[s.id] ?? 0;
  return {
    ...s,
    plannedEta: shiftTimestamp(s.eta, -slip),
    actualEta: s.status === "delivered" ? s.eta : null,
  };
}

const allSummaries: ShipmentSummary[] = [...dashboardShipments, ...extraShipments].map(toSummary);

function inboundStageFor(s: ShipmentSummary): InboundStage | null {
  if (s.status === "delivered") return null;
  const site = onSite[s.id];
  if (site) return site.stage;
  return s.status === "delayed" ? "delayed" : "expected";
}

function buildMilestones(s: ShipmentSummary): ShipmentMilestone[] {
  const site = onSite[s.id];
  const booked = shiftTimestamp(s.plannedEta, -36 * 60);
  const pickup = shiftTimestamp(s.plannedEta, -12 * 60);
  const arrival = s.actualEta ?? site?.arrivedAt ?? s.eta;
  const arrived = s.status === "delivered" || Boolean(site);

  const step = (
    id: string,
    label: string,
    state: ShipmentMilestone["state"],
    at: string | null,
    note?: string,
  ): ShipmentMilestone => ({ id, label, state, at, estimated: state !== "completed", note });

  if (s.status === "scheduled") {
    return [
      step("booked", "Booked", "completed", booked),
      step("pickup", "Pickup", "current", shiftTimestamp(s.eta, -8 * 60), "Scheduled, not yet collected"),
      step("transit", "In transit", "upcoming", null),
      step("arrival", "Arrival at destination", "upcoming", s.eta),
      step("delivery", "Delivered", "upcoming", null),
    ];
  }

  const base: ShipmentMilestone[] = [
    step("booked", "Booked", "completed", booked),
    step("pickup", "Picked up", "completed", pickup),
    step("transit", "In transit", arrived ? "completed" : "current", shiftTimestamp(pickup, 30)),
  ];

  if (s.status === "delivered") {
    return [
      ...base,
      step("arrival", "Arrival at destination", "completed", arrival),
      step("delivery", "Delivered", "completed", shiftTimestamp(arrival, 40)),
    ];
  }
  if (site) {
    return [
      ...base,
      step("arrival", "Arrival at destination", "completed", arrival, "Checked in at gate"),
      step(
        "delivery",
        "Unloading & delivery",
        "current",
        null,
        site.stage === "awaiting-unloading" ? "Waiting to be unloaded" : "Waiting for dock assignment",
      ),
    ];
  }
  return [
    ...base,
    step("arrival", "Arrival at destination", "upcoming", s.eta, s.status === "delayed" ? "Running late" : undefined),
    step("delivery", "Delivered", "upcoming", null),
  ];
}

function buildEtaHistory(s: ShipmentSummary): EtaRevision[] {
  const history: EtaRevision[] = [
    { recordedAt: shiftTimestamp(s.plannedEta, -36 * 60), eta: s.plannedEta, reason: "Original schedule at booking" },
  ];
  if (s.eta !== s.plannedEta) {
    const early = diffMinutes(s.plannedEta, s.eta) < 0;
    history.push({
      recordedAt: shiftTimestamp(s.eta, early ? -2 * 60 : -4 * 60),
      eta: s.eta,
      reason: early ? "Carrier reported an earlier arrival" : (delayNotes[s.id] ?? s.exception?.summary ?? "Carrier updated estimate"),
    });
  }
  return history;
}

function buildOperationalStatus(s: ShipmentSummary): string {
  const site = onSite[s.id];
  if (s.status === "delivered") return "Delivered and unloaded.";
  if (site) return site.note;
  if (s.status === "scheduled") return "Booked and waiting for pickup.";
  if (s.status === "delayed") return delayNotes[s.id] ?? "Running behind the planned ETA.";
  return "On the road and tracking to the current ETA.";
}

export function buildDetail(s: ShipmentSummary): ShipmentDetail {
  return {
    ...s,
    operationalStatus: buildOperationalStatus(s),
    milestones: buildMilestones(s),
    etaHistory: buildEtaHistory(s),
    relatedExceptions: exceptions.filter((e) => e.shipmentId === s.id),
    relatedApprovals: approvals.items.filter((a) => a.shipmentId === s.id),
  };
}

export const shipmentSummaries: ShipmentSummary[] = allSummaries;

export function findShipmentDetail(id: string): ShipmentDetail | null {
  const found = allSummaries.find((s) => s.id === id);
  return found ? buildDetail(found) : null;
}

export const inboundShipments: InboundShipment[] = allSummaries.flatMap((s) => {
  const stage = inboundStageFor(s);
  if (!stage) return [];
  const site = onSite[s.id];
  return [
    {
      stage,
      shipment: s,
      arrivedAt: site?.arrivedAt ?? null,
      note: site?.note ?? (stage === "delayed" ? (delayNotes[s.id] ?? "Running behind plan.") : "On schedule to arrive."),
    },
  ];
});

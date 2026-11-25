// Builds the shared domain store's seed state from the existing mock datasets.
//
// Nothing is duplicated: every collection below is read from the module that already owns it
// (shipments, driver roster, fleet, docks, appointments, exceptions, approvals, agent tasks).
// The result is frozen in practice because the reducer never mutates, so one instance is shared.
import { createDomainState, type CarrierRecord, type DomainSeed, type DomainState, type DriverRecord, type ShipmentRecord } from "@/domain/state";
import { agentTaskRecords } from "./mock-agent-operations";
import { driverAssignments, CARRIER_NAME, roster } from "./mock-driver";
import { approvalRecords, exceptionRecords } from "./mock-exception-approval";
import { getAppointmentRequests, getDockSnapshot, getFleetSchedulingSnapshot } from "./mock-facility-ops";
import { facilities } from "./mock-data";
import { MOCK_NOW, shipmentSummaries } from "./mock-shipment-ops";

/** The one "present" every mock module agrees on. The shared clock starts here. */
export const DOMAIN_SEED_NOW = MOCK_NOW;

const slug = (name: string) => name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function buildShipments(): ShipmentRecord[] {
  const stageById = new Map(driverAssignments.map((a) => [a.id, a.initialStage]));
  return shipmentSummaries.map((s) => ({ ...s, milestone: stageById.get(s.id) ?? null }));
}

function buildCarriers(): CarrierRecord[] {
  const names = new Set<string>([CARRIER_NAME, ...shipmentSummaries.map((s) => s.carrier)]);
  return [...names].sort().map((name) => ({ id: `carrier-${slug(name)}`, name }));
}

function buildDrivers(): DriverRecord[] {
  return roster.map((r) => ({ ...r, carrier: CARRIER_NAME }));
}

export function buildDomainSeed(): DomainSeed {
  const fleet = getFleetSchedulingSnapshot("all");
  return {
    seededAt: DOMAIN_SEED_NOW,
    shipments: buildShipments(),
    drivers: buildDrivers(),
    carriers: buildCarriers(),
    vehicles: fleet.vehicles,
    facilities: facilities.filter((f) => f.id !== "all"),
    exceptions: exceptionRecords,
    appointments: getAppointmentRequests("all").requests,
    docks: getDockSnapshot("all").docks,
    approvals: approvalRecords,
    recommendations: fleet.recommendations,
    agentTasks: agentTaskRecords,
  };
}

let cached: DomainState | null = null;

/** The original demo state. Safe to share: the reducer never mutates it. */
export function createSeedState(): DomainState {
  return (cached ??= createDomainState(buildDomainSeed()));
}

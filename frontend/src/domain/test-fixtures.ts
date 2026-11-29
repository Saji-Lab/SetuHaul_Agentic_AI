// Deterministic fixtures for domain and store tests. Independent of the mock datasets.
import type { DomainEvent, DomainEventInput } from "./events";
import { createDomainState, type DomainSeed, type DomainState } from "./state";

export const T0 = "2026-11-23T12:00:00";

export const fixtureSeed: DomainSeed = {
  seededAt: T0,
  shipments: [
    { id: "SH-1", origin: "A", destination: "B", carrier: "Acme", status: "in-transit", eta: "2026-11-23T16:00:00", exception: null, plannedEta: "2026-11-23T15:00:00", actualEta: null, milestone: "in-transit" },
    { id: "SH-2", origin: "C", destination: "D", carrier: "Acme", status: "delivered", eta: "2026-11-23T08:00:00", exception: null, plannedEta: "2026-11-23T08:00:00", actualEta: "2026-11-23T08:05:00", milestone: "delivery-completed" },
    { id: "SH-3", origin: "E", destination: "F", carrier: "Zed", status: "scheduled", eta: "2026-11-24T09:00:00", exception: null, plannedEta: "2026-11-24T09:00:00", actualEta: null, milestone: null },
    { id: "SH-4", origin: "G", destination: "H", carrier: "Zed", status: "in-transit", eta: "2026-11-23T18:00:00", exception: null, plannedEta: "2026-11-23T18:00:00", actualEta: null, milestone: "arrived-destination" },
  ],
  drivers: [
    { id: "DRV-1", name: "Driver One", carrier: "Acme", vehicleId: "V-1", availability: "available", hoursRemaining: 8, onTimePct: 95, deliveriesLast30Days: 10 },
    { id: "DRV-2", name: "Driver Two", carrier: "Acme", vehicleId: null, availability: "off-duty", hoursRemaining: 0, onTimePct: 90, deliveriesLast30Days: 5 },
  ],
  carriers: [
    { id: "carrier-acme", name: "Acme" },
    { id: "carrier-zed", name: "Zed" },
  ],
  vehicles: [
    { id: "V-1", type: "Van", carrier: "Acme", facilityId: "f-1", status: "available", currentAssignment: null, capacityTonnes: 10, utilizationPct: 0 },
    { id: "V-2", type: "Van", carrier: "Acme", facilityId: "f-1", status: "maintenance", currentAssignment: null, capacityTonnes: 10, utilizationPct: 0 },
  ],
  facilities: [{ id: "f-1", name: "Facility One", code: "F-1", location: "Town" }],
  exceptions: [
    { id: "EX-1", type: "Delay", severity: "high", status: "open", shipmentId: "SH-1", facilityId: "f-1", carrier: "Acme", detectedAt: "2026-11-23T10:00:00", owner: null, recommendedAction: "Reroute", approvalId: "AP-1" },
  ],
  appointments: [
    { id: "APT-1", shipmentId: "SH-3", facilityId: "f-1", carrier: "Zed", requestedSlot: { date: "2026-11-24", start: "09:00", end: "10:00" }, confirmedSlot: null, dockPreference: "inbound", status: "pending", submittedAt: "2026-11-23T09:00:00" },
  ],
  docks: [
    { id: "D-1", facilityId: "f-1", type: "inbound", status: "available", assignment: null, scheduledArrival: null, actualArrival: null, estimatedCompletion: null, lateByMinutes: 0, overrunMinutes: 0 },
    { id: "D-2", facilityId: "f-1", type: "inbound", status: "maintenance", assignment: null, scheduledArrival: null, actualArrival: null, estimatedCompletion: null, lateByMinutes: 0, overrunMinutes: 0 },
  ],
  approvals: [
    { id: "AP-1", requestType: "Reroute request", shipmentId: "SH-1", exceptionId: "EX-1", facilityId: "f-1", initiatedBy: "AI", requestedAction: "Reroute SH-1", risk: "high", requestedAt: "2026-11-23T10:30:00", status: "pending" },
    { id: "AP-2", requestType: "Dock reschedule", shipmentId: "SH-3", exceptionId: null, facilityId: "f-1", initiatedBy: "AI", requestedAction: "Move dock", risk: "low", requestedAt: "2026-11-23T09:30:00", status: "approved", decidedAt: "2026-11-23T09:45:00" },
  ],
  recommendations: [
    { id: "REC-1", facilityId: "f-1", vehicleId: "V-1", shipmentId: "SH-3", title: "Assign V-1 to SH-3", rationale: "Closest", impact: "Saves time", impactMinutes: 20, priority: "medium" },
  ],
  agentTasks: [
    { id: "TASK-1", agentId: "AG-1", agentName: "Agent", type: "Triage", shipmentId: "SH-1", exceptionId: "EX-1", approvalId: null, facilityId: "f-1", status: "queued", priority: "high", createdAt: "2026-11-23T11:00:00", startedAt: null, completedAt: null, durationMinutes: null, resultSummary: "" },
  ],
};

export const fixtureState = (): DomainState => createDomainState(fixtureSeed);

let counter = 0;
/** Builds a complete event with a deterministic ID and timestamp. */
export function makeEvent(input: DomainEventInput, overrides: { id?: string; at?: string } = {}): DomainEvent {
  counter += 1;
  return { causedBy: null, ...input, id: overrides.id ?? `test-evt-${counter}`, at: overrides.at ?? T0 } as DomainEvent;
}

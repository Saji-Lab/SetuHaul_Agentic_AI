// Illustrative mock data for facility overview, dock monitoring, fleet scheduling and appointments.
// Nothing here is live and nothing reflects a real backend. The "present" is fixed at MOCK_NOW.
//
// Relationships (kept consistent on purpose):
//   Facility 1──* Dock, QueuedVehicle, FleetVehicle, SchedulingRecommendation, AppointmentRequest
//   Dock/Queue entries reference shipment IDs from the existing sample shipment set.
//   Every vehicle on a dock or in the queue also appears in the fleet as "assigned".
//   Facility metrics (available/occupied docks, utilisation, queue size, alerts) are DERIVED from
//   the dock and queue records below, so the overview can never disagree with the dock screen.
//   Shipment-to-facility association is illustrative: shipment IDs are reused from the sample set,
//   whose origin/destination cities do not necessarily match the facility city.
import type {
  AppointmentRequest,
  AppointmentSnapshot,
  Dock,
  DockSnapshot,
  DockStatus,
  DockType,
  Facility,
  FacilityAlert,
  FacilityOverview,
  FacilityOverviewSnapshot,
  FacilityScope,
  FleetSchedulingSnapshot,
  FleetVehicle,
  QueuedVehicle,
  SchedulingRecommendation,
} from "@/types/operations";
import { diffMinutes, formatDuration } from "@/lib/format";
import { facilities as allFacilities } from "./mock-data";
import { MOCK_NOW } from "./mock-shipment-ops";

export const QUEUE_DELAY_THRESHOLD_MINUTES = 45;

const realFacilities: Facility[] = allFacilities.filter((f) => f.id !== "all");
const at = (hhmm: string, day = "2026-11-23") => `${day}T${hhmm}:00`;

// ---------------------------------------------------------------- docks

interface DockSeed {
  n: number;
  type: DockType;
  status: DockStatus;
  /** [shipmentId, vehicleId, carrier] */
  who?: [string, string, string];
  sched?: string;
  actual?: string;
  est?: string;
  note?: string;
}

function buildDocks(facilityId: string, prefix: string, seeds: DockSeed[]): Dock[] {
  return seeds.map((d) => {
    const sched = d.sched ? at(d.sched) : null;
    const actual = d.actual ? at(d.actual) : null;
    const est = d.est ? at(d.est) : null;
    return {
      id: `${prefix}-D${String(d.n).padStart(2, "0")}`,
      facilityId,
      type: d.type,
      status: d.status,
      assignment: d.who ? { shipmentId: d.who[0], vehicleId: d.who[1], carrier: d.who[2] } : null,
      scheduledArrival: sched,
      actualArrival: actual,
      estimatedCompletion: est,
      lateByMinutes: sched && actual ? Math.max(0, diffMinutes(sched, actual)) : 0,
      overrunMinutes: est && d.status === "occupied" ? Math.max(0, diffMinutes(est, MOCK_NOW)) : 0,
      note: d.note,
    };
  });
}

const docks: Dock[] = [
  ...buildDocks("chi-01", "CHI", [
    { n: 1, type: "inbound", status: "occupied", who: ["SH-48158", "VH-1041", "Prairie Haulage"], sched: "10:30", actual: "10:38", est: "12:30" },
    { n: 2, type: "inbound", status: "occupied", who: ["SH-48162", "VH-1042", "Keystone Transport"], sched: "10:50", actual: "11:05", est: "11:45" },
    { n: 3, type: "inbound", status: "reserved", who: ["SH-48129", "VH-1043", "Northline Freight"], sched: "15:30" },
    { n: 4, type: "inbound", status: "occupied", who: ["SH-48190", "VH-1048", "Meridian Logistics"], sched: "09:45", actual: "10:20", est: "12:20" },
    { n: 5, type: "outbound", status: "occupied", who: ["SH-48213", "VH-1044", "Northline Freight"], sched: "11:00", actual: "11:00", est: "12:40" },
    { n: 6, type: "outbound", status: "available" },
    { n: 7, type: "cross-dock", status: "reserved", who: ["SH-48207", "VH-1045", "Meridian Logistics"], sched: "13:15" },
    { n: 8, type: "cross-dock", status: "maintenance", note: "Dock leveler fault; out of service (illustrative)" },
  ]),
  ...buildDocks("dal-02", "DAL", [
    { n: 1, type: "inbound", status: "occupied", who: ["SH-48112", "VH-2011", "Prairie Haulage"], sched: "10:00", actual: "10:05", est: "12:10" },
    { n: 2, type: "inbound", status: "available" },
    { n: 3, type: "outbound", status: "occupied", who: ["SH-48094", "VH-2012", "Northline Freight"], sched: "11:15", actual: "11:20", est: "12:25" },
    { n: 4, type: "outbound", status: "reserved", who: ["SH-48098", "VH-2013", "Summit Freight Lines"], sched: "14:00" },
    { n: 5, type: "cross-dock", status: "available" },
    { n: 6, type: "cross-dock", status: "available" },
  ]),
  ...buildDocks("atl-03", "ATL", [
    { n: 1, type: "inbound", status: "occupied", who: ["SH-48117", "VH-3011", "Southbound Carriers"], sched: "09:30", actual: "10:15", est: "12:45" },
    { n: 2, type: "inbound", status: "occupied", who: ["SH-48137", "VH-3012", "Southbound Carriers"], sched: "11:00", actual: "11:32", est: "12:30" },
    { n: 3, type: "inbound", status: "maintenance", note: "Door seal replacement (illustrative)" },
    { n: 4, type: "outbound", status: "occupied", who: ["SH-48086", "VH-3013", "Prairie Haulage"], sched: "11:30", actual: "11:35", est: "13:00" },
    { n: 5, type: "outbound", status: "occupied", who: ["SH-48101", "VH-3014", "Keystone Transport"], sched: "10:40", actual: "10:44", est: "11:40" },
    { n: 6, type: "cross-dock", status: "reserved", who: ["SH-48133", "VH-3015", "Meridian Logistics"], sched: "13:30" },
  ]),
  ...buildDocks("lax-04", "LAX", [
    { n: 1, type: "inbound", status: "occupied", who: ["SH-48151", "VH-4011", "Pacific Haul Co."], sched: "09:20", actual: "09:44", est: "12:20" },
    { n: 2, type: "inbound", status: "occupied", who: ["SH-48122", "VH-4012", "Pacific Haul Co."], sched: "11:00", actual: "11:10", est: "12:50" },
    { n: 3, type: "inbound", status: "reserved", who: ["SH-48090", "VH-4013", "Cascade Freightways"], sched: "16:00" },
    { n: 4, type: "outbound", status: "available" },
    { n: 5, type: "outbound", status: "occupied", who: ["SH-48198", "VH-4014", "Southbound Carriers"], sched: "11:30", actual: "11:33", est: "12:15" },
    { n: 6, type: "cross-dock", status: "available" },
  ]),
];

// ---------------------------------------------------------------- queue

function queued(
  facilityId: string,
  id: string,
  vehicleId: string,
  shipmentId: string,
  carrier: string,
  sched: string,
  arrived: string,
  needs: DockType,
): QueuedVehicle {
  return {
    id,
    facilityId,
    vehicleId,
    shipmentId,
    carrier,
    scheduledArrival: at(sched),
    arrivedAt: at(arrived),
    waitingMinutes: diffMinutes(at(arrived), MOCK_NOW),
    needs,
  };
}

const queue: QueuedVehicle[] = [
  queued("chi-01", "Q-CHI-1", "VH-1047", "SH-48126", "Cascade Freightways", "10:30", "10:55", "inbound"),
  queued("chi-01", "Q-CHI-2", "VH-1046", "SH-48141", "Gulf Coast Transport", "11:00", "11:20", "inbound"),
  queued("atl-03", "Q-ATL-1", "VH-3016", "SH-48155", "Gulf Coast Transport", "10:30", "10:50", "inbound"),
  queued("atl-03", "Q-ATL-2", "VH-3017", "SH-48169", "Keystone Transport", "11:15", "11:25", "inbound"),
  queued("atl-03", "Q-ATL-3", "VH-3018", "SH-48172", "Pacific Haul Co.", "11:30", "11:40", "outbound"),
  queued("lax-04", "Q-LAX-1", "VH-4015", "SH-48148", "Summit Freight Lines", "11:45", "11:48", "inbound"),
];

// ---------------------------------------------------------------- alerts

const seededAlerts: FacilityAlert[] = [
  { id: "AL-LAX-1", facilityId: "lax-04", severity: "low", message: "SH-48090 is delayed by chain restrictions; dock LAX-D03 is reserved for 16:00 and may need re-timing." },
  { id: "AL-DAL-1", facilityId: "dal-02", severity: "low", message: "Light activity: three docks idle with no queue." },
];

const severityRank = { high: 0, medium: 1, low: 2 } as const;

function alertsFor(facilityId: string): FacilityAlert[] {
  const own = docks.filter((d) => d.facilityId === facilityId);
  const q = queue.filter((v) => v.facilityId === facilityId);
  const derived: FacilityAlert[] = [];

  const longWaits = q.filter((v) => v.waitingMinutes >= QUEUE_DELAY_THRESHOLD_MINUTES);
  if (longWaits.length > 0) {
    const longest = Math.max(...longWaits.map((v) => v.waitingMinutes));
    derived.push({
      id: `AL-${facilityId}-queue`,
      facilityId,
      severity: "high",
      message: `${longWaits.length} vehicle${longWaits.length > 1 ? "s" : ""} waiting ${QUEUE_DELAY_THRESHOLD_MINUTES}+ minutes (longest ${formatDuration(longest)}).`,
    });
  }
  for (const d of own.filter((x) => x.status === "maintenance")) {
    derived.push({ id: `AL-${d.id}-maint`, facilityId, severity: "medium", message: `${d.id} is under maintenance, reducing ${d.type} capacity.` });
  }
  for (const d of own.filter((x) => x.overrunMinutes > 0)) {
    derived.push({ id: `AL-${d.id}-overrun`, facilityId, severity: "medium", message: `${d.id} is ${formatDuration(d.overrunMinutes)} past its estimated completion.` });
  }
  return [...derived, ...seededAlerts.filter((a) => a.facilityId === facilityId)].sort(
    (a, b) => severityRank[a.severity] - severityRank[b.severity],
  );
}

// ---------------------------------------------------------------- overview

/** Illustrative shipment volumes today, per facility. Not derived from the shipment list. */
const volumes: Record<string, { inbound: number; outbound: number }> = {
  "chi-01": { inbound: 42, outbound: 27 },
  "dal-02": { inbound: 23, outbound: 31 },
  "atl-03": { inbound: 36, outbound: 29 },
  "lax-04": { inbound: 48, outbound: 19 },
};

function normaliseScope(facilityId: FacilityScope): string {
  return realFacilities.some((f) => f.id === facilityId) ? (facilityId as string) : "all";
}

function dockCounts(facilityId: string) {
  const own = docks.filter((d) => d.facilityId === facilityId);
  const count = (s: DockStatus) => own.filter((d) => d.status === s).length;
  const occupied = count("occupied");
  const maintenance = count("maintenance");
  const operable = own.length - maintenance;
  return {
    totalDocks: own.length,
    availableDocks: count("available"),
    occupiedDocks: occupied,
    reservedDocks: count("reserved"),
    maintenanceDocks: maintenance,
    utilizationPct: operable > 0 ? Math.round((occupied / operable) * 100) : 0,
  };
}

function buildOverview(facility: Facility): FacilityOverview {
  const q = queue.filter((v) => v.facilityId === facility.id);
  const counts = dockCounts(facility.id);
  const own = docks.filter((d) => d.facilityId === facility.id);
  const longest = q.length ? Math.max(...q.map((v) => v.waitingMinutes)) : 0;
  const nextReserved = own
    .filter((d) => d.status === "reserved" && d.scheduledArrival && d.assignment)
    .sort((a, b) => (a.scheduledArrival as string).localeCompare(b.scheduledArrival as string))[0];
  const late = own.filter((d) => d.lateByMinutes > 0).length;

  const activity = [
    `${counts.occupiedDocks} of ${counts.totalDocks - counts.maintenanceDocks} operable docks are working a vehicle.`,
    q.length > 0
      ? `${q.length} vehicle${q.length > 1 ? "s" : ""} waiting in the yard queue; longest wait ${formatDuration(longest)}.`
      : "No vehicles waiting in the yard queue.",
    nextReserved?.scheduledArrival && nextReserved.assignment
      ? `Next reserved arrival: ${nextReserved.assignment.shipmentId} at ${nextReserved.scheduledArrival.slice(11, 16)} on ${nextReserved.id}.`
      : "No further dock reservations in the sample window.",
    late > 0 ? `${late} vehicle${late > 1 ? "s" : ""} on dock arrived after the scheduled slot.` : "All vehicles on dock arrived on schedule.",
  ];

  return {
    facility,
    inboundShipments: volumes[facility.id].inbound,
    outboundShipments: volumes[facility.id].outbound,
    ...counts,
    queueSize: q.length,
    longestWaitMinutes: longest,
    alerts: alertsFor(facility.id),
    activity,
  };
}

export function getFacilityOverview(facilityId: FacilityScope): FacilityOverviewSnapshot {
  const scope = normaliseScope(facilityId);
  const all = realFacilities.map(buildOverview);
  const inScope = scope === "all" ? all : all.filter((o) => o.facility.id === scope);
  const sum = (pick: (o: FacilityOverview) => number) => inScope.reduce((n, o) => n + pick(o), 0);
  const occupied = sum((o) => o.occupiedDocks);
  const operable = sum((o) => o.totalDocks - o.maintenanceDocks);
  return {
    asOf: MOCK_NOW,
    scope,
    facilities: all,
    aggregate: {
      inboundShipments: sum((o) => o.inboundShipments),
      outboundShipments: sum((o) => o.outboundShipments),
      totalDocks: sum((o) => o.totalDocks),
      availableDocks: sum((o) => o.availableDocks),
      occupiedDocks: occupied,
      reservedDocks: sum((o) => o.reservedDocks),
      maintenanceDocks: sum((o) => o.maintenanceDocks),
      utilizationPct: operable > 0 ? Math.round((occupied / operable) * 100) : 0,
      queueSize: sum((o) => o.queueSize),
      longestWaitMinutes: Math.max(0, ...inScope.map((o) => o.longestWaitMinutes)),
    },
    alerts: inScope.flatMap((o) => o.alerts).sort((a, b) => severityRank[a.severity] - severityRank[b.severity]),
  };
}

export function getDockSnapshot(facilityId: FacilityScope): DockSnapshot {
  const scope = normaliseScope(facilityId);
  const inScope = <T extends { facilityId: string }>(items: T[]) =>
    scope === "all" ? items : items.filter((i) => i.facilityId === scope);
  return {
    asOf: MOCK_NOW,
    scope,
    docks: inScope(docks),
    queue: [...inScope(queue)].sort((a, b) => b.waitingMinutes - a.waitingMinutes),
    queueDelayThresholdMinutes: QUEUE_DELAY_THRESHOLD_MINUTES,
  };
}

// ---------------------------------------------------------------- fleet

const vehicleTypes = ["53' Dry Van", "Reefer Trailer", "Box Truck", "Flatbed", "Container Chassis"];
const capacityByType: Record<string, number> = {
  "53' Dry Van": 20,
  "Reefer Trailer": 18,
  "Box Truck": 6,
  Flatbed: 22,
  "Container Chassis": 28,
};

/** Deterministic pseudo-variation so mock vehicles are not all identical. */
function seeded(id: string, mod: number): number {
  return [...id].reduce((n, c) => n + c.charCodeAt(0), 0) % mod;
}

function assignedVehicle(
  facilityId: string,
  vehicleId: string,
  carrier: string,
  shipmentId: string,
  summary: string,
): FleetVehicle {
  const type = vehicleTypes[seeded(vehicleId, vehicleTypes.length)];
  return {
    id: vehicleId,
    type,
    carrier,
    facilityId,
    status: "assigned",
    currentAssignment: { shipmentId, summary },
    capacityTonnes: capacityByType[type],
    utilizationPct: 60 + seeded(vehicleId, 38),
  };
}

function freeVehicle(
  facilityId: string,
  id: string,
  type: string,
  carrier: string,
  status: "available" | "maintenance",
): FleetVehicle {
  return {
    id,
    type,
    carrier,
    facilityId,
    status,
    currentAssignment: null,
    capacityTonnes: capacityByType[type],
    utilizationPct: 0,
  };
}

// Vehicles on a dock or in the queue are derived from those records, so the fleet agrees with them.
const fleet: FleetVehicle[] = [
  ...docks.flatMap((d) =>
    d.assignment
      ? [
          assignedVehicle(
            d.facilityId,
            d.assignment.vehicleId,
            d.assignment.carrier,
            d.assignment.shipmentId,
            d.status === "reserved" ? `Reserved for ${d.id}` : `${d.type === "outbound" ? "Loading" : "Unloading"} at ${d.id}`,
          ),
        ]
      : [],
  ),
  ...queue.map((q) => assignedVehicle(q.facilityId, q.vehicleId, q.carrier, q.shipmentId, "Waiting in yard queue")),
  freeVehicle("chi-01", "VH-1051", "53' Dry Van", "Northline Freight", "available"),
  freeVehicle("chi-01", "VH-1052", "Reefer Trailer", "Meridian Logistics", "available"),
  freeVehicle("chi-01", "VH-1053", "Box Truck", "Keystone Transport", "available"),
  freeVehicle("chi-01", "VH-1054", "Flatbed", "Prairie Haulage", "maintenance"),
  freeVehicle("dal-02", "VH-2021", "53' Dry Van", "Gulf Coast Transport", "available"),
  freeVehicle("dal-02", "VH-2022", "Reefer Trailer", "Summit Freight Lines", "available"),
  freeVehicle("atl-03", "VH-3021", "53' Dry Van", "Southbound Carriers", "available"),
  freeVehicle("atl-03", "VH-3022", "Box Truck", "Gulf Coast Transport", "available"),
  freeVehicle("lax-04", "VH-4021", "53' Dry Van", "Pacific Haul Co.", "available"),
  freeVehicle("lax-04", "VH-4022", "Container Chassis", "Pacific Haul Co.", "available"),
];

function rec(
  n: number,
  facilityId: string,
  vehicleId: string,
  shipmentId: string,
  priority: SchedulingRecommendation["priority"],
  rationale: string,
  impact: string,
  impactMinutes: number,
): SchedulingRecommendation {
  return {
    id: `REC-${String(n).padStart(3, "0")}`,
    facilityId,
    vehicleId,
    shipmentId,
    title: `Assign ${vehicleId} to ${shipmentId}`,
    rationale,
    impact,
    impactMinutes,
    priority,
  };
}

const recommendations: SchedulingRecommendation[] = [
  rec(1, "chi-01", "VH-1051", "SH-48184", "high", "Current driver is near the hours-of-service limit. VH-1051 is idle at this facility with matching dry-van capacity.", "Could avoid roughly 150 minutes of additional delay and reduce exception risk on SH-48184.", 150),
  rec(2, "chi-01", "VH-1052", "SH-48207", "medium", "SH-48207 is reserved on cross-dock CHI-D07 for 13:15 and the reefer lane is otherwise free.", "Pre-positioning could save about 40 minutes of dock dwell during reload.", 40),
  rec(3, "dal-02", "VH-2021", "SH-48098", "low", "Outbound dock DAL-D04 is reserved for 14:00; an idle dry van at the same site can cover if the booked carrier slips.", "Backup coverage; no change to current plan unless the booked vehicle is late.", 0),
  rec(4, "atl-03", "VH-3022", "SH-48172", "medium", "SH-48172 is queued for an outbound dock but all outbound docks are occupied. Cross-dock ATL-D06 frees up after 13:30.", "May cut queue wait by around 20 minutes; uses a box truck, so load size must be confirmed.", 20),
  rec(5, "lax-04", "VH-4021", "SH-48090", "medium", "SH-48090 is delayed by chain restrictions and its dock slot (LAX-D03, 16:00) may be missed.", "Staging a spare vehicle could protect the 16:00 slot and free the dock sooner if the delay clears.", 60),
  rec(6, "lax-04", "VH-4022", "SH-48148", "low", "A container chassis is idle on site and SH-48148 is waiting in the yard queue for an inbound dock.", "Minor: unloading could start once an inbound dock frees; chassis swap saves a short yard move.", 15),
];

export function getFleetSchedulingSnapshot(facilityId: FacilityScope): FleetSchedulingSnapshot {
  const scope = normaliseScope(facilityId);
  const inScope = <T extends { facilityId: string }>(items: T[]) =>
    scope === "all" ? items : items.filter((i) => i.facilityId === scope);
  return {
    asOf: MOCK_NOW,
    scope,
    vehicles: inScope(fleet),
    recommendations: inScope(recommendations),
  };
}

// ---------------------------------------------------------------- appointments

function appt(
  n: number,
  shipmentId: string,
  facilityId: string,
  carrier: string,
  req: [string, string, string],
  status: AppointmentRequest["status"],
  opts: { dock?: DockType; confirmed?: [string, string, string]; submitted: string; note?: string },
): AppointmentRequest {
  return {
    id: `APT-${2400 + n}`,
    shipmentId,
    facilityId,
    carrier,
    requestedSlot: { date: req[0], start: req[1], end: req[2] },
    confirmedSlot: opts.confirmed ? { date: opts.confirmed[0], start: opts.confirmed[1], end: opts.confirmed[2] } : null,
    dockPreference: opts.dock ?? null,
    status,
    submittedAt: opts.submitted,
    note: opts.note,
  };
}

const D23 = "2026-11-23";
const D24 = "2026-11-24";
const D25 = "2026-11-25";

const appointments: AppointmentRequest[] = [
  appt(1, "SH-48122", "lax-04", "Pacific Haul Co.", [D24, "09:00", "10:00"], "pending", { dock: "inbound", submitted: at("08:15") }),
  appt(2, "SH-48117", "atl-03", "Southbound Carriers", [D24, "14:00", "15:00"], "pending", { submitted: at("09:40"), note: "Carrier asks for a late-afternoon slot." }),
  appt(3, "SH-48098", "dal-02", "Summit Freight Lines", [D25, "10:00", "11:00"], "pending", { dock: "outbound", submitted: at("10:05") }),
  appt(4, "SH-48094", "chi-01", "Northline Freight", [D23, "16:00", "17:00"], "pending", { dock: "inbound", submitted: at("07:50"), note: "Same-day request; inbound docks are busy." }),
  appt(5, "SH-48090", "lax-04", "Cascade Freightways", [D24, "08:00", "09:00"], "pending", { dock: "inbound", submitted: at("11:10"), note: "Shipment is delayed; slot may need to move." }),
  appt(6, "SH-48129", "chi-01", "Northline Freight", [D23, "15:30", "16:30"], "approved", { dock: "inbound", confirmed: [D23, "15:30", "16:30"], submitted: at("06:30") }),
  appt(7, "SH-48112", "dal-02", "Prairie Haulage", [D24, "11:00", "12:00"], "approved", { confirmed: [D24, "12:00", "13:00"], submitted: at("06:55"), note: "Confirmed one hour later than requested." }),
  appt(8, "SH-48133", "atl-03", "Meridian Logistics", [D23, "13:30", "14:30"], "approved", { dock: "cross-dock", confirmed: [D23, "13:30", "14:30"], submitted: at("05:20") }),
  appt(9, "SH-48086", "atl-03", "Prairie Haulage", [D24, "06:00", "07:00"], "rejected", { submitted: at("07:05"), note: "Rejected: slot outside facility operating hours." }),
  appt(10, "SH-48207", "chi-01", "Meridian Logistics", [D23, "13:15", "14:15"], "approved", { dock: "cross-dock", confirmed: [D23, "13:15", "14:15"], submitted: at("05:45") }),
  appt(11, "SH-48184", "dal-02", "Southbound Carriers", [D25, "13:00", "14:00"], "pending", { submitted: at("11:30") }),
  appt(12, "SH-48148", "lax-04", "Summit Freight Lines", [D24, "10:00", "11:00"], "rejected", { dock: "inbound", submitted: at("08:50"), note: "Rejected: cold-chain inspection needed before booking." }),
];

export function getAppointmentRequests(facilityId: FacilityScope): AppointmentSnapshot {
  const scope = normaliseScope(facilityId);
  return {
    asOf: MOCK_NOW,
    scope,
    requests: scope === "all" ? appointments : appointments.filter((a) => a.facilityId === scope),
  };
}

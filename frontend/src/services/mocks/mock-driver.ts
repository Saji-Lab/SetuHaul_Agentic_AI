// Deterministic mock data for the Driver Application and the shared carrier fleet.
// Shipment records come from the Operations dataset so IDs and ETAs stay consistent.
import { diffMinutes, shiftTimestamp } from "@/lib/format";
import type {
  Appointment,
  CargoInfo,
  DriverActivity,
  DriverExceptionRecord,
  DriverProfile,
  DriverShipmentBase,
  MilestoneStage,
  VehicleInfo,
} from "@/types/driver";
import { MILESTONE_STAGES, STAGE_META } from "@/types/driver";
import type { CarrierVehicle } from "@/types/carrier";
import { shipmentSummaries } from "./mock-shipment-ops";

export const CARRIER_NAME = "Northline Freight";

/** The one demo identity. Not a real account; the login form accepts any password of 4+ characters. */
export const DEMO_DRIVER_ID = "DRV-1042";

export interface RosterEntry {
  id: string;
  name: string;
  vehicleId: string | null;
  availability: DriverProfile["availability"];
  hoursRemaining: number;
  onTimePct: number;
  deliveriesLast30Days: number;
}

export const roster: RosterEntry[] = [
  { id: "DRV-1042", name: "Marcus Rivera", vehicleId: "TRK-2101", availability: "on-route", hoursRemaining: 6.5, onTimePct: 96.4, deliveriesLast30Days: 38 },
  { id: "DRV-1057", name: "Elena Kowalski", vehicleId: "TRK-2102", availability: "on-route", hoursRemaining: 4, onTimePct: 94.1, deliveriesLast30Days: 33 },
  { id: "DRV-1063", name: "Tomasz Nowak", vehicleId: "TRK-2103", availability: "on-break", hoursRemaining: 8, onTimePct: 91.7, deliveriesLast30Days: 29 },
  { id: "DRV-1071", name: "Aisha Rahman", vehicleId: "TRK-2104", availability: "available", hoursRemaining: 10.5, onTimePct: 97.2, deliveriesLast30Days: 41 },
  { id: "DRV-1078", name: "Daniel Okafor", vehicleId: "TRK-2105", availability: "available", hoursRemaining: 9, onTimePct: 92.9, deliveriesLast30Days: 31 },
  { id: "DRV-1085", name: "Grace Lindqvist", vehicleId: null, availability: "off-duty", hoursRemaining: 0, onTimePct: 95.0, deliveriesLast30Days: 35 },
];

export const vehicles: CarrierVehicle[] = [
  { id: "TRK-2101", type: "53 ft dry van", status: "assigned", driverId: "DRV-1042" },
  { id: "TRK-2102", type: "53 ft dry van", status: "assigned", driverId: "DRV-1057" },
  { id: "TRK-2103", type: "48 ft reefer", status: "available", driverId: "DRV-1063" },
  { id: "TRK-2104", type: "53 ft dry van", status: "available", driverId: "DRV-1071" },
  { id: "TRK-2105", type: "48 ft flatbed", status: "available", driverId: "DRV-1078" },
  { id: "TRK-2106", type: "53 ft dry van", status: "available", driverId: null },
  { id: "TRK-2107", type: "48 ft reefer", status: "maintenance", driverId: null },
  { id: "TRK-2108", type: "53 ft dry van", status: "maintenance", driverId: null },
];

function vehicleInfo(id: string): VehicleInfo {
  const v = vehicles.find((x) => x.id === id);
  return { id, type: v?.type ?? "Tractor-trailer" };
}

interface AssignmentSeed {
  shipmentId: string;
  driverId: string;
  vehicleId: string;
  pickupFacility: string;
  pickupDoor: string;
  deliveryFacility: string;
  deliveryDoor: string;
  cargo: CargoInfo;
  initialStage: MilestoneStage;
}

const assignments: AssignmentSeed[] = [
  {
    shipmentId: "SH-48213", driverId: "DRV-1042", vehicleId: "TRK-2101",
    pickupFacility: "Chicago Cross-Dock (CHI-01)", pickupDoor: "Door 14",
    deliveryFacility: "Columbus Retail DC", deliveryDoor: "Door 7",
    cargo: { description: "Palletized consumer goods", pallets: 22, weightLb: 14800, handling: "Keep dry. Do not double-stack." },
    initialStage: "in-transit",
  },
  {
    shipmentId: "SH-48129", driverId: "DRV-1042", vehicleId: "TRK-2101",
    pickupFacility: "Detroit Origin Yard", pickupDoor: "Gate B",
    deliveryFacility: "Cleveland Receiving Dock", deliveryDoor: "Door 3",
    cargo: { description: "Automotive parts", pallets: 18, weightLb: 21200, handling: "Heavy load. Strap every pallet." },
    initialStage: "pickup-completed",
  },
  {
    shipmentId: "SH-48155", driverId: "DRV-1042", vehicleId: "TRK-2101",
    pickupFacility: "Newark Freight Terminal", pickupDoor: "Door 22",
    deliveryFacility: "Boston Distribution Center", deliveryDoor: "Door 11",
    cargo: { description: "Packaged food (ambient)", pallets: 24, weightLb: 17600, handling: "Ambient temperature. Check the seal on delivery." },
    initialStage: "in-transit",
  },
  {
    shipmentId: "SH-48094", driverId: "DRV-1057", vehicleId: "TRK-2102",
    pickupFacility: "Syracuse Transfer Yard", pickupDoor: "Door 5",
    deliveryFacility: "Buffalo Retail DC", deliveryDoor: "Door 9",
    cargo: { description: "Household goods", pallets: 20, weightLb: 12400, handling: "Fragile items on the top rows." },
    initialStage: "in-transit",
  },
];

export const driverAssignments: DriverShipmentBase[] = assignments.flatMap((a) => {
  const summary = shipmentSummaries.find((s) => s.id === a.shipmentId);
  if (!summary) return [];
  const pickup: Appointment = {
    facility: a.pickupFacility,
    door: a.pickupDoor,
    at: shiftTimestamp(summary.plannedEta, -12 * 60),
    graceMinutes: 30,
  };
  const delivery: Appointment = {
    facility: a.deliveryFacility,
    door: a.deliveryDoor,
    at: summary.plannedEta,
    graceMinutes: 30,
  };
  return [
    {
      ...summary,
      driverId: a.driverId,
      vehicle: vehicleInfo(a.vehicleId),
      cargo: a.cargo,
      pickup,
      delivery,
      initialStage: a.initialStage,
    },
  ];
});

/** Minutes (relative to the pickup appointment) at which each stage happened before this session. */
const seedOffsets: Record<MilestoneStage, number> = {
  assigned: -36 * 60,
  "arrived-pickup": -10,
  "pickup-completed": 35,
  "in-transit": 60,
  "arrived-destination": 0,
  "delivery-completed": 0,
};

export function seedStageTimes(s: DriverShipmentBase): Partial<Record<MilestoneStage, string>> {
  const upTo = MILESTONE_STAGES.indexOf(s.initialStage);
  const times: Partial<Record<MilestoneStage, string>> = {};
  MILESTONE_STAGES.slice(0, upTo + 1).forEach((stage) => {
    times[stage] = shiftTimestamp(s.pickup.at, seedOffsets[stage]);
  });
  return times;
}

export function buildSeedHistory(): { activity: DriverActivity[]; exceptions: DriverExceptionRecord[] } {
  const activity: DriverActivity[] = [];
  const exceptions: DriverExceptionRecord[] = [];

  driverAssignments.forEach((s) => {
    const times = seedStageTimes(s);
    MILESTONE_STAGES.forEach((stage) => {
      const at = times[stage];
      if (!at) return;
      activity.push({
        id: `ACT-${s.id}-${stage}`,
        shipmentId: s.id,
        kind: stage === "assigned" ? "assignment" : "milestone",
        message: STAGE_META[stage].label,
        at,
        simulated: false,
      });
    });
    if (s.eta !== s.plannedEta) {
      activity.push({
        id: `ACT-${s.id}-eta`,
        shipmentId: s.id,
        kind: "eta-update",
        message: "ETA revised by dispatch",
        at: shiftTimestamp(s.eta, -4 * 60),
        simulated: false,
      });
    }
    if (s.exception) {
      exceptions.push({
        id: `EX-OPS-${s.id.slice(3)}`,
        shipmentId: s.id,
        category: "other",
        description: s.exception.summary,
        location: "Flagged by Operations",
        delayMinutes: Math.max(0, diffMinutes(s.plannedEta, s.eta)),
        revisedEta: s.eta,
        notes: "",
        reportedAt: shiftTimestamp(s.eta, -4 * 60),
        source: "operations",
        simulated: false,
      });
    }
  });
  return { activity, exceptions };
}

export function toDriverProfile(entry: RosterEntry): DriverProfile {
  return {
    id: entry.id,
    name: entry.name,
    initials: entry.name.split(" ").map((p) => p[0]).join(""),
    carrier: CARRIER_NAME,
    vehicleId: entry.vehicleId ?? "Unassigned",
    availability: entry.availability,
    hoursRemaining: entry.hoursRemaining,
    isDemoIdentity: true,
  };
}

// Deterministic mock data for the Carrier Portal, derived from the shared fleet and Operations shipments.
import type { CarrierDriver, CarrierProfile, CarrierShipment } from "@/types/carrier";
import { diffMinutes } from "@/lib/format";
import { CARRIER_NAME, driverAssignments, roster } from "./mock-driver";

export const carrierProfile: CarrierProfile = {
  id: "CAR-NL",
  name: CARRIER_NAME,
  contactName: "Hannah Brooks",
  initials: "HB",
};

export const carrierShipments: CarrierShipment[] = driverAssignments.map((s) => ({
  id: s.id,
  driverId: s.driverId,
  driverName: roster.find((r) => r.id === s.driverId)?.name ?? s.driverId,
  vehicleId: s.vehicle.id,
  origin: s.origin,
  destination: s.destination,
  status: s.status,
  eta: s.eta,
  plannedEta: s.plannedEta,
  delayMinutes: diffMinutes(s.plannedEta, s.eta),
  exception: s.exception,
}));

export const carrierDrivers: CarrierDriver[] = roster.map((r) => {
  const mine = carrierShipments.filter((s) => s.driverId === r.id && s.status !== "delivered");
  // The shipment with the earliest ETA is the one the driver is working on.
  const current = [...mine].sort((a, b) => a.eta.localeCompare(b.eta))[0];
  return {
    id: r.id,
    name: r.name,
    vehicleId: r.vehicleId,
    availability: r.availability,
    currentShipmentId: current?.id ?? null,
    assignedShipmentCount: mine.length,
    onTimePct: r.onTimePct,
    deliveriesLast30Days: r.deliveriesLast30Days,
    openExceptions: mine.filter((s) => s.exception !== null).length,
  };
});

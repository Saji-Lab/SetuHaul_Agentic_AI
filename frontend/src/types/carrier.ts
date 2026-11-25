// Domain types for the Carrier Portal. UI-facing shapes only; NOT a backend API contract.
import type { Availability } from "@/types/driver";
import type { ShipmentStatus, VehicleStatus, ShipmentException } from "@/types/operations";

export interface CarrierProfile {
  id: string;
  name: string;
  contactName: string;
  initials: string;
}

export interface CarrierVehicle {
  id: string;
  type: string;
  status: VehicleStatus;
  driverId: string | null;
}

export interface CarrierDriver {
  id: string;
  name: string;
  vehicleId: string | null;
  availability: Availability;
  currentShipmentId: string | null;
  assignedShipmentCount: number;
  onTimePct: number;
  deliveriesLast30Days: number;
  openExceptions: number;
}

export interface CarrierShipment {
  id: string;
  driverId: string;
  driverName: string;
  vehicleId: string;
  origin: string;
  destination: string;
  status: ShipmentStatus;
  eta: string;
  plannedEta: string;
  /** Minutes the ETA is later than plan (negative when early). */
  delayMinutes: number;
  /** When the shipment was delivered. Only set once it is delivered; `eta` then holds the last estimate. */
  actualEta?: string | null;
  exception: ShipmentException | null;
}

export interface CarrierDashboardSnapshot {
  carrier: CarrierProfile;
  asOf: string;
  totalAssignedShipments: number;
  activeDrivers: number;
  totalDrivers: number;
  onTimePct: number;
  delayedShipments: CarrierShipment[];
  pendingExceptions: CarrierShipment[];
  fleet: { total: number; available: number; assigned: number; maintenance: number };
  recentShipments: CarrierShipment[];
}

export interface CarrierService {
  getDashboard(): Promise<CarrierDashboardSnapshot>;
  getShipments(): Promise<CarrierShipment[]>;
  getDrivers(): Promise<CarrierDriver[]>;
  getProfile(): Promise<CarrierProfile>;
}

import type { CarrierService } from "@/types/carrier";
import { MOCK_NOW } from "./mock-shipment-ops";
import { vehicles } from "./mock-driver";
import { carrierDrivers, carrierProfile, carrierShipments } from "./mock-carrier";

export const mockCarrierService: CarrierService = {
  async getProfile() {
    return carrierProfile;
  },
  async getShipments() {
    return carrierShipments;
  },
  async getDrivers() {
    return carrierDrivers;
  },
  async getDashboard() {
    const open = carrierShipments.filter((s) => s.status !== "delivered");
    const deliveries = carrierDrivers.reduce((sum, d) => sum + d.deliveriesLast30Days, 0);
    const weighted = carrierDrivers.reduce((sum, d) => sum + d.onTimePct * d.deliveriesLast30Days, 0);
    return {
      carrier: carrierProfile,
      asOf: MOCK_NOW,
      totalAssignedShipments: carrierShipments.length,
      activeDrivers: carrierDrivers.filter((d) => d.availability === "on-route").length,
      totalDrivers: carrierDrivers.length,
      onTimePct: Math.round((weighted / deliveries) * 10) / 10,
      delayedShipments: open.filter((s) => s.status === "delayed" || s.delayMinutes > 15),
      pendingExceptions: open.filter((s) => s.exception !== null),
      fleet: {
        total: vehicles.length,
        available: vehicles.filter((v) => v.status === "available").length,
        assigned: vehicles.filter((v) => v.status === "assigned").length,
        maintenance: vehicles.filter((v) => v.status === "maintenance").length,
      },
      recentShipments: carrierShipments,
    };
  },
};

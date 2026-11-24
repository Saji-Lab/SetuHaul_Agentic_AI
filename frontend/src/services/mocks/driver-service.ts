import type { DriverService } from "@/types/driver";
import { MOCK_NOW } from "./mock-shipment-ops";
import { DEMO_DRIVER_ID, buildSeedHistory, seedStageTimes, driverAssignments, roster, toDriverProfile } from "./mock-driver";

/** In-memory adapter for the single demo driver. Async to match a future network adapter. */
export const mockDriverService: DriverService = {
  async getProfile() {
    const entry = roster.find((r) => r.id === DEMO_DRIVER_ID) ?? roster[0];
    return toDriverProfile(entry);
  },
  async getAssignedShipments() {
    return driverAssignments.filter((s) => s.driverId === DEMO_DRIVER_ID);
  },
  async getShipment(id) {
    return driverAssignments.find((s) => s.id === id && s.driverId === DEMO_DRIVER_ID) ?? null;
  },
  async getSeed() {
    const mine = driverAssignments.filter((s) => s.driverId === DEMO_DRIVER_ID);
    const { activity, exceptions } = buildSeedHistory();
    const ids = new Set(mine.map((s) => s.id));
    return {
      now: MOCK_NOW,
      activity: activity.filter((a) => ids.has(a.shipmentId)),
      exceptions: exceptions.filter((e) => ids.has(e.shipmentId)),
      stageTimes: Object.fromEntries(mine.map((s) => [s.id, seedStageTimes(s)])),
    };
  },
};

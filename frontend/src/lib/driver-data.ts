import { driverService } from "@/services/driver";
import type { DriverBootstrap } from "./driver-shipments";

/** Server-side loader for the base data every driver page overlays with session changes. */
export async function loadDriverBootstrap(): Promise<DriverBootstrap> {
  const [shipments, seed] = await Promise.all([driverService.getAssignedShipments(), driverService.getSeed()]);
  return { shipments, seed };
}

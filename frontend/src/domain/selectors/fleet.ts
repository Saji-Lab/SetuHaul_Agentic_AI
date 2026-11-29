import type { FleetVehicle } from "@/types/operations";
import type { DomainState, DriverRecord, RecommendationEntry } from "../state";

export const selectVehicles = (s: DomainState): FleetVehicle[] => Object.values(s.vehicles);

export const selectAvailableVehicles = (s: DomainState): FleetVehicle[] => selectVehicles(s).filter((v) => v.status === "available");

export const selectVehicleForShipment = (s: DomainState, shipmentId: string): FleetVehicle | undefined =>
  selectVehicles(s).find((v) => v.currentAssignment?.shipmentId === shipmentId);

export const selectDrivers = (s: DomainState): DriverRecord[] => Object.values(s.drivers);

export const selectDriverById = (s: DomainState, id: string): DriverRecord | undefined => s.drivers[id];

export const selectAvailableDrivers = (s: DomainState): DriverRecord[] => selectDrivers(s).filter((d) => d.availability === "available");

export const selectRecommendations = (s: DomainState): RecommendationEntry[] => Object.values(s.recommendations);

export const selectProposedRecommendations = (s: DomainState): RecommendationEntry[] =>
  selectRecommendations(s).filter((r) => r.status === "proposed");

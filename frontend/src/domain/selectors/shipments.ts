import type { ShipmentStatus } from "@/types/operations";
import type { DomainState, ShipmentRecord } from "../state";

export const selectShipments = (s: DomainState): ShipmentRecord[] => Object.values(s.shipments);

export const selectShipmentById = (s: DomainState, id: string): ShipmentRecord | undefined => s.shipments[id];

export const selectShipmentsByStatus = (s: DomainState, status: ShipmentStatus): ShipmentRecord[] =>
  selectShipments(s).filter((x) => x.status === status);

/** Everything not yet delivered. */
export const selectActiveShipments = (s: DomainState): ShipmentRecord[] =>
  selectShipments(s).filter((x) => x.status !== "delivered");

export const selectShipmentsByCarrier = (s: DomainState, carrier: string): ShipmentRecord[] =>
  selectShipments(s).filter((x) => x.carrier === carrier);

export const isShipmentDelivered = (s: DomainState, id: string): boolean => s.shipments[id]?.status === "delivered";

import type { DriverAvailabilityChangedEvent, RecommendationDecidedEvent, VehicleAssignedEvent } from "../events";
import type { DomainState } from "../state";
import { isOutcome, requireOpenShipment } from "./shipments";
import { accept, reject, withEntity, type HandlerOutcome } from "./result";

export function handleVehicleAssigned(state: DomainState, event: VehicleAssignedEvent): HandlerOutcome {
  const vehicle = state.vehicles[event.entityId];
  if (!vehicle) return reject("unknown-entity", `Vehicle ${event.entityId} does not exist.`);
  const { shipmentId, summary } = event.payload;

  if (shipmentId === null) {
    if (vehicle.status !== "assigned") return reject("invalid-transition", `Vehicle ${vehicle.id} is ${vehicle.status}; only an assigned vehicle can be released.`);
    const next = { ...vehicle, status: "available" as const, currentAssignment: null };
    return accept({ ...state, vehicles: withEntity(state.vehicles, vehicle.id, next) }, `Vehicle ${vehicle.id} released`);
  }

  if (vehicle.status !== "available") return reject("invalid-transition", `Vehicle ${vehicle.id} is ${vehicle.status} and cannot be assigned.`);
  const shipment = requireOpenShipment(state, shipmentId);
  if (isOutcome(shipment)) return shipment;
  const next = {
    ...vehicle,
    status: "assigned" as const,
    currentAssignment: { shipmentId, summary: summary ?? `${shipment.origin} to ${shipment.destination}` },
  };
  return accept({ ...state, vehicles: withEntity(state.vehicles, vehicle.id, next) }, `Vehicle ${vehicle.id} assigned to ${shipmentId}`);
}

export function handleDriverAvailability(state: DomainState, event: DriverAvailabilityChangedEvent): HandlerOutcome {
  const driver = state.drivers[event.entityId];
  if (!driver) return reject("unknown-entity", `Driver ${event.entityId} does not exist.`);
  const { availability } = event.payload;
  if (!["on-route", "available", "on-break", "off-duty"].includes(availability)) return reject("invalid-payload", `Unknown availability "${String(availability)}".`);
  if (driver.availability === availability) return reject("invalid-transition", `Driver ${driver.id} is already ${availability}.`);
  if (driver.hoursRemaining <= 0 && (availability === "available" || availability === "on-route")) {
    return reject("invalid-transition", `Driver ${driver.id} has no driving hours remaining.`);
  }
  return accept(
    { ...state, drivers: withEntity(state.drivers, driver.id, { ...driver, availability }) },
    `Driver ${driver.id} is now ${availability}`,
  );
}

export function handleRecommendationDecided(state: DomainState, event: RecommendationDecidedEvent): HandlerOutcome {
  const entry = state.recommendations[event.entityId];
  if (!entry) return reject("unknown-entity", `Recommendation ${event.entityId} does not exist.`);
  const { decision } = event.payload;
  if (decision !== "accepted" && decision !== "dismissed") return reject("invalid-payload", `Unknown decision "${String(decision)}".`);
  if (entry.status !== "proposed") return reject("invalid-transition", `Recommendation ${entry.id} is already ${entry.status}.`);
  const next = { ...entry, status: decision, decidedAt: event.at };
  return accept({ ...state, recommendations: withEntity(state.recommendations, entry.id, next) }, `Recommendation ${entry.id} ${decision}`);
}

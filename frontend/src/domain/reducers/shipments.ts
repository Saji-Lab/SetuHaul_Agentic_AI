import { MILESTONE_STAGES } from "@/types/driver";
import { diffMinutes } from "@/lib/format";
import type { ShipmentEtaUpdatedEvent, ShipmentMilestoneAdvancedEvent } from "../events";
import type { DomainState, ShipmentRecord } from "../state";
import { accept, isTimestamp, reject, withEntity, type HandlerOutcome } from "./result";

/** Slippage beyond this many minutes counts as delayed (the rule the driver app always used). */
export const DELAY_THRESHOLD_MINUTES = 15;

/** Shared guard: a delivered shipment is final. Returns the shipment, or an outcome to reject with. */
export function requireOpenShipment(state: DomainState, shipmentId: string): ShipmentRecord | HandlerOutcome {
  const shipment = state.shipments[shipmentId];
  if (!shipment) return reject("unknown-entity", `Shipment ${shipmentId} does not exist.`);
  if (shipment.status === "delivered") return reject("entity-immutable", `Shipment ${shipmentId} is already delivered and cannot be changed.`);
  return shipment;
}

export const isOutcome = (v: ShipmentRecord | HandlerOutcome): v is HandlerOutcome => "ok" in v;

export function handleEtaUpdated(state: DomainState, event: ShipmentEtaUpdatedEvent): HandlerOutcome {
  const shipment = requireOpenShipment(state, event.entityId);
  if (isOutcome(shipment)) return shipment;
  if (!isTimestamp(event.payload.eta)) return reject("invalid-payload", "ETA must be a timestamp like 2026-11-23T16:40:00.");
  if (event.payload.eta === shipment.eta) return reject("invalid-transition", `Shipment ${shipment.id} already has this ETA.`);
  // A late ETA flags the shipment as delayed; recovering to within the threshold clears a delay.
  const late = diffMinutes(shipment.plannedEta, event.payload.eta) > DELAY_THRESHOLD_MINUTES;
  const status = late ? "delayed" : shipment.status === "delayed" ? "in-transit" : shipment.status;
  return accept(
    { ...state, shipments: withEntity(state.shipments, shipment.id, { ...shipment, eta: event.payload.eta, status }) },
    `Shipment ${shipment.id} ETA updated`,
  );
}

export function handleMilestoneAdvanced(state: DomainState, event: ShipmentMilestoneAdvancedEvent): HandlerOutcome {
  const shipment = requireOpenShipment(state, event.entityId);
  if (isOutcome(shipment)) return shipment;
  const { from, to } = event.payload;
  if (shipment.milestone === null) return reject("invalid-transition", `Shipment ${shipment.id} has no driver milestones.`);
  if (shipment.milestone !== from) return reject("invalid-transition", `Shipment ${shipment.id} is at "${shipment.milestone}", not "${String(from)}".`);
  const i = MILESTONE_STAGES.indexOf(from);
  if (i < 0 || MILESTONE_STAGES[i + 1] !== to) return reject("invalid-transition", `"${String(to)}" does not directly follow "${String(from)}".`);
  const next: ShipmentRecord = {
    ...shipment,
    milestone: to,
    ...(to === "delivery-completed" ? { status: "delivered" as const, actualEta: event.at } : {}),
  };
  return accept({ ...state, shipments: withEntity(state.shipments, shipment.id, next) }, `Shipment ${shipment.id} milestone ${to}`);
}

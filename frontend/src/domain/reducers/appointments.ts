import type { AppointmentSlot } from "@/types/operations";
import type { AppointmentChangedEvent } from "../events";
import type { DomainState } from "../state";
import { accept, reject, withEntity, type HandlerOutcome } from "./result";

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const validSlot = (s: AppointmentSlot) =>
  /^\d{4}-\d{2}-\d{2}$/.test(s.date) && TIME.test(s.start) && TIME.test(s.end) && s.start < s.end;

export function handleAppointmentChanged(state: DomainState, event: AppointmentChangedEvent): HandlerOutcome {
  const current = state.appointments[event.entityId];
  if (!current) return reject("unknown-entity", `Appointment ${event.entityId} does not exist.`);
  const { status, confirmedSlot, note } = event.payload;
  if (status !== "approved" && status !== "rejected") return reject("invalid-payload", `Appointments can only be approved or rejected, not "${String(status)}".`);
  if (current.status !== "pending") return reject("invalid-transition", `Appointment ${current.id} is already ${current.status}.`);
  const slot = status === "approved" ? (confirmedSlot ?? current.requestedSlot) : null;
  if (slot && !validSlot(slot)) return reject("invalid-payload", "Slot needs a date, and start/end times with start before end.");
  const next = { ...current, status, confirmedSlot: slot, ...(note !== undefined ? { note } : {}) };
  return accept({ ...state, appointments: withEntity(state.appointments, current.id, next) }, `Appointment ${current.id} ${status}`);
}

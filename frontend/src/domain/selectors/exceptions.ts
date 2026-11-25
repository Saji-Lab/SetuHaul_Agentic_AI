import type { ExceptionRecord } from "@/types/operations";
import type { DomainState } from "../state";

export const selectExceptions = (s: DomainState): ExceptionRecord[] => Object.values(s.exceptions);

export const selectExceptionById = (s: DomainState, id: string): ExceptionRecord | undefined => s.exceptions[id];

/** Anything not resolved or closed. */
export const selectOpenExceptions = (s: DomainState): ExceptionRecord[] =>
  selectExceptions(s).filter((e) => e.status !== "resolved" && e.status !== "closed");

export const selectExceptionsForShipment = (s: DomainState, shipmentId: string): ExceptionRecord[] =>
  selectExceptions(s).filter((e) => e.shipmentId === shipmentId);

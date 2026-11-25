import type { AppointmentRequest, AppointmentStatus, Dock } from "@/types/operations";
import type { DomainState } from "../state";

export const selectAppointments = (s: DomainState): AppointmentRequest[] => Object.values(s.appointments);

export const selectAppointmentsByStatus = (s: DomainState, status: AppointmentStatus): AppointmentRequest[] =>
  selectAppointments(s).filter((a) => a.status === status);

export const selectAppointmentsForShipment = (s: DomainState, shipmentId: string): AppointmentRequest[] =>
  selectAppointments(s).filter((a) => a.shipmentId === shipmentId);

export const selectDocks = (s: DomainState): Dock[] => Object.values(s.docks);

export const selectDocksForFacility = (s: DomainState, facilityId: string): Dock[] =>
  selectDocks(s).filter((d) => d.facilityId === facilityId);

export const selectDockForShipment = (s: DomainState, shipmentId: string): Dock | undefined =>
  selectDocks(s).find((d) => d.assignment?.shipmentId === shipmentId);

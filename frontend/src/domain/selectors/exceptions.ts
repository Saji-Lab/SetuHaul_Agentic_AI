import type { ExceptionRecord } from "@/types/operations";
import { EXCEPTION_CATEGORY_LABELS, type ExceptionCategory } from "@/types/driver";
import type { DomainState } from "../state";

export const selectExceptions = (s: DomainState): ExceptionRecord[] => Object.values(s.exceptions);

export const selectExceptionById = (s: DomainState, id: string): ExceptionRecord | undefined => s.exceptions[id];

/** Anything not resolved or closed. */
export const selectOpenExceptions = (s: DomainState): ExceptionRecord[] =>
  selectExceptions(s).filter((e) => e.status !== "resolved" && e.status !== "closed");

export const selectExceptionsForShipment = (s: DomainState, shipmentId: string): ExceptionRecord[] =>
  selectExceptions(s).filter((e) => e.shipmentId === shipmentId);

/** Seeded Operations exception IDs run EX-3085..EX-3094; generated IDs continue after the highest one in use. */
const EXCEPTION_ID_FLOOR = 3099;

/** Next free Operations exception ID (`EX-3xxx`), unique against seeded and generated records alike. */
export function nextExceptionId(s: DomainState): string {
  let max = EXCEPTION_ID_FLOOR;
  for (const id of Object.keys(s.exceptions)) {
    const m = /^EX-(\d+)$/.exec(id);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `EX-${max + 1}`;
}

/**
 * An exception a new driver report on the same shipment and category should be merged into:
 * still `open` or `investigating`. Resolved, closed and awaiting-approval exceptions never match.
 * Seeded exceptions carry no `category`, so they match on their free-text type instead.
 */
export function findReusableException(s: DomainState, shipmentId: string, category: ExceptionCategory): ExceptionRecord | undefined {
  const label = EXCEPTION_CATEGORY_LABELS[category];
  return selectExceptionsForShipment(s, shipmentId)
    .filter((e) => e.status === "open" || e.status === "investigating")
    .filter((e) => (e.category ? e.category === category : e.type === label))
    .sort((a, b) => b.detectedAt.localeCompare(a.detectedAt) || b.id.localeCompare(a.id))[0];
}

/** Destination state to the nearest facility. Mirrors the illustrative mapping in the analytics mock. */
const STATE_TO_FACILITY: Record<string, string> = {
  IL: "chi-01", OH: "chi-01", IN: "chi-01", MI: "chi-01", MN: "chi-01", WI: "chi-01", MO: "chi-01", KY: "chi-01", NE: "chi-01",
  TX: "dal-02", OK: "dal-02", NM: "dal-02", LA: "dal-02", AR: "dal-02",
  GA: "atl-03", NC: "atl-03", FL: "atl-03", TN: "atl-03", VA: "atl-03", MD: "atl-03", PA: "atl-03", NJ: "atl-03", NY: "atl-03", MA: "atl-03",
  CA: "lax-04", AZ: "lax-04", NV: "lax-04", WA: "lax-04", OR: "lax-04", ID: "lax-04", UT: "lax-04", CO: "lax-04",
};

/**
 * The facility a shipment is associated with. Shipments carry no facility, so use the first record that
 * does (dock, appointment, exception, agent task), then the destination state, then the first facility.
 */
export function resolveShipmentFacility(s: DomainState, shipmentId: string): string {
  const dock = Object.values(s.docks).find((d) => d.assignment?.shipmentId === shipmentId);
  if (dock) return dock.facilityId;
  const appointment = Object.values(s.appointments).find((a) => a.shipmentId === shipmentId);
  if (appointment) return appointment.facilityId;
  const exception = selectExceptionsForShipment(s, shipmentId)[0];
  if (exception) return exception.facilityId;
  const task = Object.values(s.agentTasks).find((t) => t.shipmentId === shipmentId);
  if (task) return task.facilityId;
  const known = new Set(Object.keys(s.facilities));
  const stateCode = s.shipments[shipmentId]?.destination.split(",")[1]?.trim() ?? "";
  const mapped = STATE_TO_FACILITY[stateCode];
  if (mapped && (known.size === 0 || known.has(mapped))) return mapped;
  return Object.keys(s.facilities)[0] ?? "chi-01";
}

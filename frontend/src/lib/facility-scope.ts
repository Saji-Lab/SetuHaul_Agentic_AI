/** Query parameter that carries the selected facility across facility-scoped pages. */
export const FACILITY_PARAM = "facility";

/** Normalises a raw `?facility=` value. Anything missing or "all" means the aggregate view. */
export function parseFacilityParam(raw: string | string[] | undefined | null): string | undefined {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return value && value !== "all" ? value : undefined;
}

/** Adds the facility to a path when a specific facility is selected. */
export function withFacility(path: string, facilityId: string | undefined | null): string {
  return facilityId && facilityId !== "all" ? `${path}?${FACILITY_PARAM}=${encodeURIComponent(facilityId)}` : path;
}

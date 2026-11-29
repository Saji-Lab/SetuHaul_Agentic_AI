import { ANALYTICS_RANGES, DEFAULT_ANALYTICS_RANGE, type AnalyticsRange } from "@/types/analytics";

/** Query parameters of the analytics page. The facility uses the shared `facility` parameter. */
export const RANGE_PARAM = "range";
export const CARRIER_PARAM = "carrier";

const first = (raw: string | string[] | undefined | null) => (Array.isArray(raw) ? raw[0] : raw) ?? undefined;

/** Unknown or missing values fall back to the default range. */
export function parseRangeParam(raw: string | string[] | undefined | null): AnalyticsRange {
  const n = Number(first(raw));
  return ANALYTICS_RANGES.find((r) => r === n) ?? DEFAULT_ANALYTICS_RANGE;
}

/** Returns the carrier only when it is one the data knows; anything else means "all carriers". */
export function parseCarrierParam(raw: string | string[] | undefined | null, carriers: string[]): string | undefined {
  const value = first(raw);
  return value && carriers.includes(value) ? value : undefined;
}

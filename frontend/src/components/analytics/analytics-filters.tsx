"use client";

import { useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { FilterX, Loader2, MapPin } from "lucide-react";
import { ANALYTICS_RANGES, DEFAULT_ANALYTICS_RANGE, type AnalyticsRange } from "@/types/analytics";
import type { Facility } from "@/types/operations";
import { FACILITY_PARAM } from "@/lib/facility-scope";
import { CARRIER_PARAM, RANGE_PARAM } from "@/lib/analytics-scope";
import { cn } from "@/lib/utils";
import { controlClass, secondaryButtonClass } from "@/components/operations/facility-shared";

/**
 * Filter bar. Everything lives in the URL: the date range and carrier are set here, the facility is set by the
 * shared header selector (shown here read-only). The server page re-renders with the new filters, so a control
 * can never change its label without changing the data.
 */
export function AnalyticsFilters({
  range,
  carrier,
  carriers,
  facility,
}: {
  range: AnalyticsRange;
  carrier: string | undefined;
  carriers: string[];
  facility: Facility | undefined;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [pending, startTransition] = useTransition();

  const update = (mutate: (p: URLSearchParams) => void) => {
    const next = new URLSearchParams(searchParams.toString());
    mutate(next);
    const qs = next.toString();
    startTransition(() => router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false }));
  };

  const setRange = (r: AnalyticsRange) =>
    update((p) => (r === DEFAULT_ANALYTICS_RANGE ? p.delete(RANGE_PARAM) : p.set(RANGE_PARAM, String(r))));
  const setCarrier = (c: string) => update((p) => (c ? p.set(CARRIER_PARAM, c) : p.delete(CARRIER_PARAM)));
  const clear = () =>
    update((p) => {
      p.delete(RANGE_PARAM);
      p.delete(CARRIER_PARAM);
      p.delete(FACILITY_PARAM);
    });

  const filtered = range !== DEFAULT_ANALYTICS_RANGE || Boolean(carrier) || Boolean(facility);

  return (
    <div
      className="flex flex-wrap items-end gap-x-5 gap-y-3 rounded-xl border border-border bg-card p-4 shadow-xs"
      role="search"
      aria-label="Analytics filters"
      aria-busy={pending}
    >
      <div>
        <p id="range-label" className="mb-1 text-xs font-medium text-muted-foreground">
          Date range
        </p>
        <div role="group" aria-labelledby="range-label" className="inline-flex rounded-lg border border-input bg-background p-0.5">
          {ANALYTICS_RANGES.map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={r === range}
              onClick={() => setRange(r)}
              className={cn(
                "h-9 rounded-md px-3 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:h-8",
                r === range ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {r} days
            </button>
          ))}
        </div>
      </div>

      <div>
        <label htmlFor="analytics-carrier" className="mb-1 block text-xs font-medium text-muted-foreground">
          Carrier
        </label>
        <select id="analytics-carrier" className={cn(controlClass, "min-w-48")} value={carrier ?? ""} onChange={(e) => setCarrier(e.target.value)}>
          <option value="">All carriers</option>
          {carriers.map((c) => (
            <option key={c} value={c}>
              {c}
            </option>
          ))}
        </select>
      </div>

      <div>
        <p className="mb-1 text-xs font-medium text-muted-foreground">Facility</p>
        <p className="inline-flex h-10 items-center gap-1.5 text-sm sm:h-9">
          <MapPin className="size-4 text-sidebar-primary" aria-hidden />
          <span className="font-medium">{facility ? `${facility.name} (${facility.code})` : "All facilities"}</span>
          <span className="text-xs text-muted-foreground">· change in the header selector</span>
        </p>
      </div>

      <div className="flex items-center gap-3 sm:ml-auto">
        {pending && (
          <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground" role="status">
            <Loader2 className="size-3.5 animate-spin" aria-hidden />
            Updating…
          </span>
        )}
        <button type="button" onClick={clear} disabled={!filtered} className={secondaryButtonClass}>
          <FilterX className="size-4" aria-hidden />
          Clear filters
        </button>
      </div>
    </div>
  );
}

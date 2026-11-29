"use client";

import { useMemo, useState } from "react";
import { Search, Users } from "lucide-react";
import type { CarrierDriver } from "@/types/carrier";
import type { Availability } from "@/types/driver";
import { AvailabilityBadge } from "@/components/driver/driver-ui";
import { EmptyState } from "@/components/operations/empty-state";
import { Panel } from "@/components/operations/panel";
import { useLiveCarrierDrivers } from "@/lib/use-live-data";
import { controlClass } from "./carrier-shared";

const headers = ["Driver ID", "Name", "Vehicle", "Availability", "Current shipment", "On-time (30 days)", "Exceptions"];
const availabilityOptions: [Availability, string][] = [
  ["on-route", "On route"],
  ["available", "Available"],
  ["on-break", "On break"],
  ["off-duty", "Off duty"],
];

export function CarrierDrivers({ drivers: seedDrivers }: { drivers: CarrierDriver[] }) {
  const drivers = useLiveCarrierDrivers(seedDrivers);
  const [query, setQuery] = useState("");
  const [availability, setAvailability] = useState<Availability | "all">("all");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return drivers.filter(
      (d) =>
        (availability === "all" || d.availability === availability) &&
        (!q || [d.id, d.name, d.vehicleId ?? ""].some((v) => v.toLowerCase().includes(q))),
    );
  }, [drivers, query, availability]);

  return (
    <Panel
      title="Drivers"
      description="Fictional demo drivers"
      aside={<span className="text-xs text-muted-foreground" aria-live="polite">{filtered.length} of {drivers.length} drivers</span>}
    >
      <div className="flex flex-col gap-3 border-b border-border px-5 py-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search driver ID, name or vehicle"
            aria-label="Search drivers"
            className={`${controlClass} w-full pl-9 placeholder:text-muted-foreground`}
          />
        </div>
        <select value={availability} onChange={(e) => setAvailability(e.target.value as Availability | "all")} aria-label="Filter by availability" className={`${controlClass} sm:w-48`}>
          <option value="all">All availability</option>
          {availabilityOptions.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
        </select>
      </div>

      {filtered.length === 0 ? (
        <EmptyState icon={Users} title="No drivers match" description="Try a different search or availability." />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/60 text-xs uppercase tracking-wide text-muted-foreground">
                {headers.map((h) => <th key={h} scope="col" className="whitespace-nowrap px-5 py-2.5 font-medium">{h}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.map((d) => (
                <tr key={d.id} className="hover:bg-muted/40">
                  <th scope="row" className="px-5 py-3 text-left font-mono text-[13px] font-medium">{d.id}</th>
                  <td className="whitespace-nowrap px-5 py-3 font-medium">{d.name}</td>
                  <td className="px-5 py-3 font-mono text-[13px]">{d.vehicleId ?? <span className="font-sans text-muted-foreground">Unassigned</span>}</td>
                  <td className="px-5 py-3"><AvailabilityBadge availability={d.availability} /></td>
                  <td className="px-5 py-3">
                    {d.currentShipmentId ? (
                      <span>
                        <span className="font-mono text-[13px]">{d.currentShipmentId}</span>
                        {d.assignedShipmentCount > 1 && <span className="text-muted-foreground"> +{d.assignedShipmentCount - 1} more</span>}
                      </span>
                    ) : (
                      <span className="text-muted-foreground">None</span>
                    )}
                  </td>
                  <td className="px-5 py-3 tabular-nums">
                    {d.onTimePct.toFixed(1)}%
                    <span className="text-xs text-muted-foreground"> · {d.deliveriesLast30Days} deliveries</span>
                  </td>
                  <td className="px-5 py-3">
                    {d.openExceptions > 0 ? (
                      <span className="rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-medium text-red-800 ring-1 ring-inset ring-red-200">{d.openExceptions} open</span>
                    ) : (
                      <span className="text-muted-foreground">None</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

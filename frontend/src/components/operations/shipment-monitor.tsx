"use client";

import { useMemo, useState } from "react";
import { PackageSearch, Search, X } from "lucide-react";
import type { Shipment, ShipmentStatus } from "@/types/operations";
import { statusMeta } from "./badges";
import { Panel } from "./panel";
import { ShipmentTable } from "./shipment-table";

type StatusFilter = ShipmentStatus | "all";

const statusOptions = Object.entries(statusMeta) as [ShipmentStatus, { label: string }][];

function matchesQuery(s: Shipment, query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [s.id, s.origin, s.destination].some((v) => v.toLowerCase().includes(q));
}

export function ShipmentMonitor({ shipments }: { shipments: Shipment[] }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");

  const filtered = useMemo(
    () =>
      shipments.filter(
        (s) => (status === "all" || s.status === status) && matchesQuery(s, query),
      ),
    [shipments, query, status],
  );

  const isFiltered = query.trim() !== "" || status !== "all";
  const reset = () => {
    setQuery("");
    setStatus("all");
  };

  return (
    <Panel
      title="Shipment Monitoring"
      description="Search by shipment ID or location, or filter by status"
      aside={
        <span className="text-xs text-muted-foreground" aria-live="polite">
          Showing {filtered.length} of {shipments.length} sample shipments
        </span>
      }
    >
      <div className="flex flex-col gap-3 border-b border-border px-5 py-3 sm:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search shipment ID, origin or destination"
            aria-label="Search shipments by ID, origin or destination"
            className="h-9 w-full rounded-lg border border-input bg-background pl-9 pr-3 text-sm outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
          />
        </div>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as StatusFilter)}
          aria-label="Filter by status"
          className="h-9 rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:w-48"
        >
          <option value="all">All statuses</option>
          {statusOptions.map(([value, { label }]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>

      {filtered.length > 0 ? (
        <ShipmentTable shipments={filtered} />
      ) : (
        <div className="flex flex-col items-center px-6 py-14 text-center" role="status">
          <span className="flex size-11 items-center justify-center rounded-full bg-muted text-muted-foreground">
            <PackageSearch className="size-5" />
          </span>
          <p className="mt-4 font-medium">No shipments match your search</p>
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">
            Try a different shipment ID or location, or clear the status filter.
          </p>
          {isFiltered && (
            <button
              type="button"
              onClick={reset}
              className="mt-4 inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-sm font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <X className="size-4" /> Clear filters
            </button>
          )}
        </div>
      )}
    </Panel>
  );
}

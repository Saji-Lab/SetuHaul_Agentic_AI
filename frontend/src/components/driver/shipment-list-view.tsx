"use client";

import { useMemo, useState } from "react";
import { PackageSearch, Search } from "lucide-react";
import type { ShipmentStatus } from "@/types/operations";
import type { DriverBootstrap } from "@/lib/driver-shipments";
import { statusMeta } from "@/components/operations/badges";
import { EmptyState } from "@/components/operations/empty-state";
import { bigInputClass, bigSecondaryClass } from "./driver-ui";
import { ShipmentCard } from "./shipment-card";
import { useDriverShipments } from "./use-driver-shipments";

const statusOptions = Object.entries(statusMeta) as [ShipmentStatus, { label: string }][];

export function DriverShipmentList({ data }: { data: DriverBootstrap }) {
  const shipments = useDriverShipments(data);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<ShipmentStatus | "all">("all");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return shipments
      .filter((s) => status === "all" || s.status === status)
      .filter((s) => !q || [s.id, s.origin, s.destination].some((v) => v.toLowerCase().includes(q)))
      .sort((a, b) => Number(b.isActive) - Number(a.isActive) || a.eta.localeCompare(b.eta));
  }, [shipments, query, status]);

  const isFiltered = query.trim() !== "" || status !== "all";

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">My shipments</h1>
        <p className="text-sm text-muted-foreground">Loads assigned to you. Tap one to see details and update progress.</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-[1fr_14rem]">
        <div className="relative">
          <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search ID, origin or destination"
            aria-label="Search shipments by ID, origin or destination"
            className={`${bigInputClass} pl-11`}
          />
        </div>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as ShipmentStatus | "all")}
          aria-label="Filter by status"
          className={bigInputClass}
        >
          <option value="all">All statuses</option>
          {statusOptions.map(([value, { label }]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
      </div>

      <p className="text-sm text-muted-foreground" aria-live="polite">
        Showing {filtered.length} of {shipments.length} shipments
      </p>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-border bg-card">
          <EmptyState
            icon={PackageSearch}
            title={isFiltered ? "No shipments match" : "No shipments assigned"}
            description={isFiltered ? "Try a different search or status." : "New loads will appear here when dispatch assigns them."}
            action={
              isFiltered ? (
                <button type="button" className={`${bigSecondaryClass} mt-4`} onClick={() => { setQuery(""); setStatus("all"); }}>
                  Clear filters
                </button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {filtered.map((s) => (
            <li key={s.id}>
              <ShipmentCard shipment={s} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

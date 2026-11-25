"use client";

import { useMemo, useState } from "react";
import { PackageSearch, Search, X } from "lucide-react";
import type { ShipmentStatus, ShipmentSummary } from "@/types/operations";
import { statusMeta } from "./badges";
import { EmptyState } from "./empty-state";
import { Pagination } from "./pagination";
import { Panel } from "./panel";
import { useLiveShipments } from "@/lib/use-live-data";
import { ShipmentListTable } from "./shipment-list-table";

const PAGE_SIZE = 10;
const statusOptions = Object.entries(statusMeta) as [ShipmentStatus, { label: string }][];

const controlClass =
  "h-9 rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";
const clearClass =
  "inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3 text-sm font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50";

function matchesQuery(s: ShipmentSummary, query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [s.id, s.origin, s.destination].some((v) => v.toLowerCase().includes(q));
}

/**
 * Client Component: owns the filter and page state. Data arrives from the
 * server page as a prop, so this logic is independent of the data source.
 */
export function ShipmentList({ shipments: seedShipments }: { shipments: ShipmentSummary[] }) {
  const shipments = useLiveShipments(seedShipments);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<ShipmentStatus | "all">("all");
  const [carrier, setCarrier] = useState("all");
  const [page, setPage] = useState(1);

  const carriers = useMemo(() => [...new Set(shipments.map((s) => s.carrier))].sort(), [shipments]);

  const filtered = useMemo(
    () =>
      shipments.filter(
        (s) =>
          (status === "all" || s.status === status) &&
          (carrier === "all" || s.carrier === carrier) &&
          matchesQuery(s, query),
      ),
    [shipments, query, status, carrier],
  );

  // Handlers reset to page 1 on any filter change; the clamp is a defensive
  // guard in case the page is ever out of range.
  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const visible = filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);

  const isFiltered = query.trim() !== "" || status !== "all" || carrier !== "all";
  const clear = () => {
    setQuery("");
    setStatus("all");
    setCarrier("all");
    setPage(1);
  };

  return (
    <Panel
      title="All shipments"
      description="Mock data — search, filter, and open a shipment for details"
      aside={
        <span className="text-xs text-muted-foreground" aria-live="polite">
          {filtered.length} of {shipments.length} sample shipments
        </span>
      }
    >
      <div className="flex flex-col gap-3 border-b border-border px-5 py-3 lg:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(1);
            }}
            placeholder="Search shipment ID, origin or destination"
            aria-label="Search shipments by ID, origin or destination"
            className={`${controlClass} w-full pl-9 placeholder:text-muted-foreground`}
          />
        </div>
        <select
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as ShipmentStatus | "all");
            setPage(1);
          }}
          aria-label="Filter by status"
          className={`${controlClass} lg:w-44`}
        >
          <option value="all">All statuses</option>
          {statusOptions.map(([value, { label }]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
        <select
          value={carrier}
          onChange={(e) => {
            setCarrier(e.target.value);
            setPage(1);
          }}
          aria-label="Filter by carrier"
          className={`${controlClass} lg:w-56`}
        >
          <option value="all">All carriers</option>
          {carriers.map((c) => (
            <option key={c} value={c}>{c}</option>
          ))}
        </select>
        <button type="button" onClick={clear} disabled={!isFiltered} className={clearClass}>
          <X className="size-4" aria-hidden /> Clear filters
        </button>
      </div>

      {filtered.length > 0 ? (
        <>
          <ShipmentListTable shipments={visible} />
          <Pagination page={currentPage} pageSize={PAGE_SIZE} total={filtered.length} onPageChange={setPage} />
        </>
      ) : (
        <EmptyState
          icon={PackageSearch}
          title="No shipments match your filters"
          description="Try a different shipment ID or location, or clear the status and carrier filters."
          action={
            <button type="button" onClick={clear} className={`${clearClass} mt-4 h-8`}>
              <X className="size-4" aria-hidden /> Clear filters
            </button>
          }
        />
      )}
    </Panel>
  );
}

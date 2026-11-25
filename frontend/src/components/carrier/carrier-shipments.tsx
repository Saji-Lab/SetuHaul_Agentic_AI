"use client";

import { useMemo, useState } from "react";
import { PackageSearch, Search, X } from "lucide-react";
import type { CarrierShipment } from "@/types/carrier";
import type { ShipmentStatus } from "@/types/operations";
import { StatusBadge, statusMeta } from "@/components/operations/badges";
import { DeliveredArrival } from "@/components/delivered-arrival";
import { EmptyState } from "@/components/operations/empty-state";
import { EtaCell } from "@/components/operations/eta-cell";
import { Panel } from "@/components/operations/panel";
import { useLiveCarrierShipments } from "@/lib/use-live-data";
import { ExceptionCell, controlClass } from "./carrier-shared";

const statusOptions = Object.entries(statusMeta) as [ShipmentStatus, { label: string }][];
const headers = ["Shipment ID", "Driver", "Vehicle", "Origin", "Destination", "Status", "ETA", "Exception"];

export function CarrierShipments({ shipments: seedShipments }: { shipments: CarrierShipment[] }) {
  const shipments = useLiveCarrierShipments(seedShipments);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<ShipmentStatus | "all">("all");
  const [driver, setDriver] = useState("all");
  const [exceptionOnly, setExceptionOnly] = useState(false);

  const drivers = useMemo(() => [...new Map(shipments.map((s) => [s.driverId, s.driverName])).entries()], [shipments]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return shipments.filter(
      (s) =>
        (status === "all" || s.status === status) &&
        (driver === "all" || s.driverId === driver) &&
        (!exceptionOnly || s.exception !== null) &&
        (!q || [s.id, s.driverName, s.vehicleId, s.origin, s.destination].some((v) => v.toLowerCase().includes(q))),
    );
  }, [shipments, query, status, driver, exceptionOnly]);

  const isFiltered = query.trim() !== "" || status !== "all" || driver !== "all" || exceptionOnly;
  const clear = () => { setQuery(""); setStatus("all"); setDriver("all"); setExceptionOnly(false); };

  return (
    <Panel
      title="Assigned shipments"
      description="Search and filter your loads"
      aside={<span className="text-xs text-muted-foreground" aria-live="polite">{filtered.length} of {shipments.length} shipments</span>}
    >
      <div className="flex flex-col gap-3 border-b border-border px-5 py-3 lg:flex-row lg:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search ID, driver, vehicle or city"
            aria-label="Search shipments"
            className={`${controlClass} w-full pl-9 placeholder:text-muted-foreground`}
          />
        </div>
        <select value={status} onChange={(e) => setStatus(e.target.value as ShipmentStatus | "all")} aria-label="Filter by status" className={`${controlClass} lg:w-40`}>
          <option value="all">All statuses</option>
          {statusOptions.map(([v, { label }]) => <option key={v} value={v}>{label}</option>)}
        </select>
        <select value={driver} onChange={(e) => setDriver(e.target.value)} aria-label="Filter by driver" className={`${controlClass} lg:w-48`}>
          <option value="all">All drivers</option>
          {drivers.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
        </select>
        <label className="flex h-9 items-center gap-2 text-sm">
          <input type="checkbox" checked={exceptionOnly} onChange={(e) => setExceptionOnly(e.target.checked)} className="size-4 accent-primary" />
          Exceptions only
        </label>
        <button
          type="button"
          onClick={clear}
          disabled={!isFiltered}
          className="inline-flex h-9 items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3 text-sm font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50"
        >
          <X className="size-4" aria-hidden /> Clear filters
        </button>
      </div>

      {filtered.length === 0 ? (
        <EmptyState icon={PackageSearch} title="No shipments match" description="Try a different search or clear the filters." />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[960px] text-left text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/60 text-xs uppercase tracking-wide text-muted-foreground">
                {headers.map((h) => <th key={h} scope="col" className="whitespace-nowrap px-5 py-2.5 font-medium">{h}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filtered.map((s) => (
                <tr key={s.id} className="hover:bg-muted/40">
                  <th scope="row" className="px-5 py-3 text-left font-mono text-[13px] font-medium">{s.id}</th>
                  <td className="whitespace-nowrap px-5 py-3">{s.driverName}</td>
                  <td className="px-5 py-3 font-mono text-[13px]">{s.vehicleId}</td>
                  <td className="px-5 py-3">{s.origin}</td>
                  <td className="px-5 py-3">{s.destination}</td>
                  <td className="px-5 py-3"><StatusBadge status={s.status} /></td>
                  <td className="px-5 py-3">
                    {s.status === "delivered" ? <DeliveredArrival deliveredAt={s.actualEta} lastEta={s.eta} /> : <EtaCell planned={s.plannedEta} eta={s.eta} />}
                  </td>
                  <td className="px-5 py-3"><ExceptionCell exception={s.exception} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

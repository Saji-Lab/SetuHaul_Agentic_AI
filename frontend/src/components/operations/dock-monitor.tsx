"use client";

import { useMemo, useState } from "react";
import { Clock, Search, SearchX, X } from "lucide-react";
import type { Dock, DockSnapshot, DockStatus, Facility, QueuedVehicle } from "@/types/operations";
import { formatDateTime, formatDuration } from "@/lib/format";
import { cn } from "@/lib/utils";
import { EmptyState } from "./empty-state";
import {
  DockStatusBadge,
  ShipmentLink,
  controlClass,
  dockStatusMeta,
  dockTypeLabel,
  secondaryButtonClass,
  thClass,
} from "./facility-shared";
import { Panel } from "./panel";

const statuses = Object.keys(dockStatusMeta) as DockStatus[];

function matchesDock(d: Dock, q: string) {
  if (!q) return true;
  return [d.id, d.assignment?.shipmentId, d.assignment?.vehicleId, d.assignment?.carrier, dockTypeLabel[d.type]]
    .filter((v): v is string => Boolean(v))
    .some((v) => v.toLowerCase().includes(q));
}

function matchesQueue(v: QueuedVehicle, q: string) {
  if (!q) return true;
  return [v.vehicleId, v.shipmentId, v.carrier].some((x) => x.toLowerCase().includes(q));
}

/** Client Component: owns search and status filter state. Data arrives already scoped by facility. */
export function DockMonitor({ snapshot, facilities }: { snapshot: DockSnapshot; facilities: Facility[] }) {
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<DockStatus | "all">("all");

  const codeOf = (id: string) => facilities.find((f) => f.id === id)?.code ?? id;
  const showFacility = snapshot.scope === "all";
  const q = query.trim().toLowerCase();

  const docks = useMemo(
    () => snapshot.docks.filter((d) => (status === "all" || d.status === status) && matchesDock(d, q)),
    [snapshot.docks, status, q],
  );
  const queue = useMemo(() => snapshot.queue.filter((v) => matchesQueue(v, q)), [snapshot.queue, q]);

  const counts = useMemo(
    () => statuses.map((s) => ({ s, n: snapshot.docks.filter((d) => d.status === s).length })),
    [snapshot.docks],
  );
  const isFiltered = q !== "" || status !== "all";
  const clear = () => {
    setQuery("");
    setStatus("all");
  };
  const threshold = snapshot.queueDelayThresholdMinutes;

  return (
    <div className="space-y-6">
      <Panel
        title="Dock occupancy"
        description="Every dock in scope, colour-coded by status"
        aside={
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Status legend">
            {counts.map(({ s, n }) => (
              <li key={s} className="inline-flex items-center gap-1.5">
                <span className={cn("size-2.5 rounded-sm", dockStatusMeta[s].dot)} aria-hidden />
                {dockStatusMeta[s].label} {n}
              </li>
            ))}
          </ul>
        }
      >
        <ul className="grid grid-cols-[repeat(auto-fill,minmax(5.5rem,1fr))] gap-2 p-5">
          {snapshot.docks.map((d) => {
            const flagged = d.lateByMinutes > 0 || d.overrunMinutes > 0;
            return (
              <li
                key={d.id}
                className={cn("relative rounded-lg border px-2.5 py-2 text-xs", dockStatusMeta[d.status].tile)}
                title={`${d.id}: ${dockStatusMeta[d.status].label}`}
              >
                <span className="block font-mono font-semibold">{d.id}</span>
                <span className="block">{dockStatusMeta[d.status].label}</span>
                {flagged && (
                  <span
                    className="absolute right-1.5 top-1.5 size-2 rounded-full bg-amber-500 ring-2 ring-white"
                    role="img"
                    aria-label="Delay flagged"
                  />
                )}
              </li>
            );
          })}
        </ul>
        <p className="border-t border-border px-5 py-2 text-xs text-muted-foreground">
          Amber dot: vehicle arrived after its scheduled slot, or unloading is past its estimate.
        </p>
      </Panel>

      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 shadow-xs lg:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search dock, shipment, vehicle or carrier"
            aria-label="Search docks and queue by dock, shipment, vehicle or carrier"
            className={`${controlClass} w-full pl-9 placeholder:text-muted-foreground`}
          />
        </div>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as DockStatus | "all")}
          aria-label="Filter docks by status"
          className={`${controlClass} lg:w-48`}
        >
          <option value="all">All dock statuses</option>
          {statuses.map((s) => (
            <option key={s} value={s}>{dockStatusMeta[s].label}</option>
          ))}
        </select>
        <button type="button" onClick={clear} disabled={!isFiltered} className={secondaryButtonClass}>
          <X className="size-4" aria-hidden /> Clear filters
        </button>
      </div>

      <Panel
        title="Docks"
        description="Status filter applies to docks; search applies to docks and the queue"
        aside={
          <span className="text-xs text-muted-foreground" aria-live="polite">
            {docks.length} of {snapshot.docks.length} docks
          </span>
        }
      >
        {docks.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[980px] text-left text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/60 text-xs uppercase tracking-wide text-muted-foreground">
                  <th scope="col" className={thClass}>Dock</th>
                  {showFacility && <th scope="col" className={thClass}>Facility</th>}
                  <th scope="col" className={thClass}>Type</th>
                  <th scope="col" className={thClass}>Status</th>
                  <th scope="col" className={thClass}>Shipment / vehicle</th>
                  <th scope="col" className={thClass}>Scheduled arrival</th>
                  <th scope="col" className={thClass}>Actual arrival</th>
                  <th scope="col" className={thClass}>Est. completion</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {docks.map((d) => (
                  <tr key={d.id} className="align-top transition-colors hover:bg-muted/40">
                    <th scope="row" className="px-4 py-3 text-left font-mono text-[13px] font-medium">{d.id}</th>
                    {showFacility && <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{codeOf(d.facilityId)}</td>}
                    <td className="px-4 py-3">{dockTypeLabel[d.type]}</td>
                    <td className="px-4 py-3"><DockStatusBadge status={d.status} /></td>
                    <td className="px-4 py-3">
                      {d.assignment ? (
                        <span className="flex flex-col">
                          <ShipmentLink id={d.assignment.shipmentId} />
                          <span className="text-xs text-muted-foreground">
                            {d.assignment.vehicleId} · {d.assignment.carrier}
                          </span>
                        </span>
                      ) : (
                        <span className="text-muted-foreground">{d.note ?? "None"}</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 tabular-nums">
                      {d.scheduledArrival ? formatDateTime(d.scheduledArrival) : <span className="text-muted-foreground">n/a</span>}
                    </td>
                    <td className="px-4 py-3">
                      {d.actualArrival ? (
                        <span className="flex flex-col">
                          <span className="whitespace-nowrap tabular-nums">{formatDateTime(d.actualArrival)}</span>
                          {d.lateByMinutes > 0 && (
                            <span className="text-xs font-medium text-amber-700">{formatDuration(d.lateByMinutes)} late</span>
                          )}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">{d.status === "reserved" ? "Not yet arrived" : "n/a"}</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {d.estimatedCompletion ? (
                        <span className="flex flex-col">
                          <span className="whitespace-nowrap tabular-nums">{formatDateTime(d.estimatedCompletion)}</span>
                          {d.overrunMinutes > 0 && (
                            <span className="text-xs font-medium text-red-700">{formatDuration(d.overrunMinutes)} overrun</span>
                          )}
                        </span>
                      ) : (
                        <span className="text-muted-foreground">n/a</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            icon={SearchX}
            title="No docks match your filters"
            description="Try a different search term or clear the status filter."
            action={
              <button type="button" onClick={clear} className={`${secondaryButtonClass} mt-4`}>
                <X className="size-4" aria-hidden /> Clear filters
              </button>
            }
          />
        )}
      </Panel>

      <Panel
        title="Waiting vehicle queue"
        description={`Longest wait first. Waits of ${threshold}+ minutes are flagged as delayed.`}
        aside={
          <span className="text-xs text-muted-foreground" aria-live="polite">
            {queue.length} of {snapshot.queue.length} waiting
          </span>
        }
      >
        {queue.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/60 text-xs uppercase tracking-wide text-muted-foreground">
                  <th scope="col" className={thClass}>Position</th>
                  <th scope="col" className={thClass}>Vehicle</th>
                  <th scope="col" className={thClass}>Shipment</th>
                  {showFacility && <th scope="col" className={thClass}>Facility</th>}
                  <th scope="col" className={thClass}>Needs</th>
                  <th scope="col" className={thClass}>Scheduled</th>
                  <th scope="col" className={thClass}>Arrived</th>
                  <th scope="col" className={thClass}>Waiting</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {queue.map((v, i) => {
                  const delayed = v.waitingMinutes >= threshold;
                  return (
                    <tr key={v.id} className={cn("transition-colors hover:bg-muted/40", delayed && "bg-amber-50/50")}>
                      <th scope="row" className="px-4 py-3 text-left tabular-nums">{i + 1}</th>
                      <td className="px-4 py-3">
                        <span className="flex flex-col">
                          <span className="font-mono text-[13px] font-medium">{v.vehicleId}</span>
                          <span className="text-xs text-muted-foreground">{v.carrier}</span>
                        </span>
                      </td>
                      <td className="px-4 py-3"><ShipmentLink id={v.shipmentId} /></td>
                      {showFacility && <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{codeOf(v.facilityId)}</td>}
                      <td className="px-4 py-3">{dockTypeLabel[v.needs]} dock</td>
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums">{formatDateTime(v.scheduledArrival)}</td>
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums">{formatDateTime(v.arrivedAt)}</td>
                      <td className="px-4 py-3">
                        <span
                          className={cn(
                            "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset",
                            delayed ? "bg-amber-50 text-amber-800 ring-amber-300" : "bg-slate-100 text-slate-700 ring-slate-200",
                          )}
                        >
                          <Clock className="size-3" aria-hidden />
                          {formatDuration(v.waitingMinutes)}
                          {delayed && <span>· Delayed</span>}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            icon={SearchX}
            title={snapshot.queue.length === 0 ? "No vehicles waiting" : "No queued vehicles match your search"}
            description={
              snapshot.queue.length === 0
                ? "The yard queue is empty in this mock snapshot."
                : "Try a different vehicle, shipment or carrier."
            }
          />
        )}
      </Panel>
    </div>
  );
}

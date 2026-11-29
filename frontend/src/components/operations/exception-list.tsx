"use client";

import { useMemo, useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import { SearchX, Search, X } from "lucide-react";
import type { ExceptionRecord, ExceptionSeverity, ExceptionStatus, Facility, FacilityScope } from "@/types/operations";
import { formatDateTime } from "@/lib/format";
import { withFacility } from "@/lib/facility-scope";
import { useLiveExceptions } from "@/lib/use-live-data";
import { EmptyState } from "./empty-state";
import {
  ApprovalLink,
  ExceptionLink,
  ExceptionSeverityBadge,
  ExceptionStatusBadge,
  exceptionSeverityMeta,
  exceptionStatusMeta,
  facilityCode,
} from "./exception-approval-shared";
import { ShipmentLink, StatTile, controlClass, secondaryButtonClass, thClass } from "./facility-shared";
import { Pagination } from "./pagination";
import { Panel } from "./panel";

const PAGE_SIZE = 10;
const severities = Object.keys(exceptionSeverityMeta) as ExceptionSeverity[];
const statuses = Object.keys(exceptionStatusMeta) as ExceptionStatus[];
const isActive = (e: ExceptionRecord) => e.status === "open" || e.status === "investigating" || e.status === "awaiting-approval";

function matches(e: ExceptionRecord, q: string, facilities: Facility[]) {
  if (!q) return true;
  const f = facilities.find((x) => x.id === e.facilityId);
  return [e.id, e.shipmentId, e.carrier, f?.name ?? "", f?.code ?? ""].some((v) => v.toLowerCase().includes(q));
}

/**
 * Client Component: owns search, filter and page state. The facility filter is the shared
 * `?facility=` URL parameter, so choosing a facility re-renders the server page with that scope.
 */
export function ExceptionList({
  items: seedItems,
  facilities,
  scope,
}: {
  items: ExceptionRecord[];
  facilities: Facility[];
  scope: FacilityScope;
}) {
  // Seed rows plus exceptions created this session (e.g. from a driver report), from the shared store.
  const items = useLiveExceptions(seedItems, scope);
  const router = useRouter();
  const pathname = usePathname();
  const [query, setQuery] = useState("");
  const [severity, setSeverity] = useState<ExceptionSeverity | "all">("all");
  const [status, setStatus] = useState<ExceptionStatus | "all">("all");
  const [type, setType] = useState("all");
  const [page, setPage] = useState(1);

  const types = useMemo(() => [...new Set(items.map((e) => e.type))].sort(), [items]);
  const q = query.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      items.filter(
        (e) =>
          (severity === "all" || e.severity === severity) &&
          (status === "all" || e.status === status) &&
          (type === "all" || e.type === type) &&
          matches(e, q, facilities),
      ),
    [items, severity, status, type, q, facilities],
  );

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const rows = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const active = items.filter(isActive);
  const count = (pred: (e: ExceptionRecord) => boolean) => items.filter(pred).length;
  const isFiltered = q !== "" || severity !== "all" || status !== "all" || type !== "all";
  const clear = () => {
    setQuery("");
    setSeverity("all");
    setStatus("all");
    setType("all");
    setPage(1);
  };
  const on = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setPage(1);
  };

  return (
    <div className="space-y-6">
      <section aria-label="Exception summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatTile label="Active exceptions" value={active.length} hint="Open, investigating or awaiting approval" />
        <StatTile label="Critical" value={active.filter((e) => e.severity === "critical").length} tone="bad" hint="Active only" />
        <StatTile label="High priority" value={active.filter((e) => e.severity === "high").length} tone="warn" hint="Active only" />
        <StatTile
          label="Awaiting action"
          value={count((e) => e.status === "open" || e.status === "awaiting-approval")}
          tone="warn"
          hint="Open or awaiting approval"
        />
        <StatTile label="Resolved" value={count((e) => e.status === "resolved")} tone="good" hint={`${count((e) => e.status === "closed")} more closed`} />
      </section>

      <div className="grid gap-3 rounded-xl border border-border bg-card p-4 shadow-xs sm:grid-cols-2 lg:grid-cols-6">
        <div className="relative sm:col-span-2 lg:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => on(setQuery)(e.target.value)}
            placeholder="Search exception, shipment, facility or carrier"
            aria-label="Search exceptions by exception ID, shipment ID, facility or carrier"
            className={`${controlClass} w-full pl-9 placeholder:text-muted-foreground`}
          />
        </div>
        <select value={severity} onChange={(e) => on(setSeverity)(e.target.value as ExceptionSeverity | "all")} aria-label="Filter by severity" className={controlClass}>
          <option value="all">All severities</option>
          {severities.map((s) => <option key={s} value={s}>{exceptionSeverityMeta[s].label}</option>)}
        </select>
        <select value={status} onChange={(e) => on(setStatus)(e.target.value as ExceptionStatus | "all")} aria-label="Filter by status" className={controlClass}>
          <option value="all">All statuses</option>
          {statuses.map((s) => <option key={s} value={s}>{exceptionStatusMeta[s].label}</option>)}
        </select>
        <select value={type} onChange={(e) => on(setType)(e.target.value)} aria-label="Filter by exception type" className={controlClass}>
          <option value="all">All types</option>
          {types.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <select
          value={scope ?? "all"}
          onChange={(e) => router.replace(withFacility(pathname, e.target.value))}
          aria-label="Filter by facility"
          className={controlClass}
        >
          {facilities.map((f) => (
            <option key={f.id} value={f.id}>{f.id === "all" ? "All facilities" : `${f.code} · ${f.name}`}</option>
          ))}
        </select>
        <div className="sm:col-span-2 lg:col-span-6">
          <button type="button" onClick={clear} disabled={!isFiltered} className={secondaryButtonClass}>
            <X className="size-4" aria-hidden /> Clear filters
          </button>
        </div>
      </div>

      <Panel
        title="Exceptions"
        description="Detected operational exceptions, newest first"
        aside={
          <span className="text-xs text-muted-foreground" aria-live="polite">
            {filtered.length} of {items.length} exceptions
          </span>
        }
      >
        {rows.length > 0 ? (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1180px] text-left text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/60 text-xs uppercase tracking-wide text-muted-foreground">
                    <th scope="col" className={thClass}>Exception</th>
                    <th scope="col" className={thClass}>Type</th>
                    <th scope="col" className={thClass}>Severity</th>
                    <th scope="col" className={thClass}>Shipment</th>
                    <th scope="col" className={thClass}>Facility</th>
                    <th scope="col" className={thClass}>Carrier</th>
                    <th scope="col" className={thClass}>Detected</th>
                    <th scope="col" className={thClass}>Status</th>
                    <th scope="col" className={thClass}>Owner</th>
                    <th scope="col" className={thClass}>Recommended action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {rows.map((e) => (
                    <tr key={e.id} className="align-top transition-colors hover:bg-muted/40">
                      <th scope="row" className="px-4 py-3 text-left"><ExceptionLink id={e.id} scope={scope} /></th>
                      <td className="px-4 py-3 font-medium">{e.type}</td>
                      <td className="px-4 py-3"><ExceptionSeverityBadge severity={e.severity} /></td>
                      <td className="px-4 py-3"><ShipmentLink id={e.shipmentId} /></td>
                      <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{facilityCode(facilities, e.facilityId)}</td>
                      <td className="px-4 py-3 text-muted-foreground">{e.carrier}</td>
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums">{formatDateTime(e.detectedAt)}</td>
                      <td className="px-4 py-3"><ExceptionStatusBadge status={e.status} /></td>
                      <td className="px-4 py-3">{e.owner ?? <span className="text-muted-foreground">Unassigned</span>}</td>
                      <td className="max-w-72 px-4 py-3">
                        <span className="block text-muted-foreground">{e.recommendedAction}</span>
                        {e.approvalId && (
                          <span className="mt-1 block text-xs text-muted-foreground">
                            Approval <ApprovalLink id={e.approvalId} scope={scope} />
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={safePage} pageSize={PAGE_SIZE} total={filtered.length} onPageChange={setPage} />
          </>
        ) : (
          <EmptyState
            icon={SearchX}
            title="No exceptions match"
            description={
              items.length === 0
                ? "There are no exceptions for the selected facility."
                : "Try a different ID, shipment, facility or carrier, or clear the filters."
            }
            action={
              isFiltered ? (
                <button type="button" onClick={clear} className={`${secondaryButtonClass} mt-4`}>
                  <X className="size-4" aria-hidden /> Clear filters
                </button>
              ) : undefined
            }
          />
        )}
      </Panel>
    </div>
  );
}

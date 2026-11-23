"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Search, SearchX, X } from "lucide-react";
import type { ApprovalDecisionStatus, ApprovalRecord, ApprovalRisk, Facility, FacilityScope } from "@/types/operations";
import { applyOverride, useDecisionOverrides } from "@/lib/approval-decisions";
import { formatDateTime } from "@/lib/format";
import { withFacility } from "@/lib/facility-scope";
import { EmptyState } from "./empty-state";
import {
  ApprovalDecisionBadge,
  ApprovalLink,
  ExceptionLink,
  RiskBadge,
  approvalDecisionMeta,
  facilityCode,
  riskMeta,
} from "./exception-approval-shared";
import { ShipmentLink, StatTile, controlClass, secondaryButtonClass, thClass } from "./facility-shared";
import { Pagination } from "./pagination";
import { Panel } from "./panel";

const PAGE_SIZE = 10;
const statuses = Object.keys(approvalDecisionMeta) as ApprovalDecisionStatus[];
const risks = Object.keys(riskMeta) as ApprovalRisk[];

function matches(a: ApprovalRecord, q: string, facilities: Facility[]) {
  if (!q) return true;
  const f = facilities.find((x) => x.id === a.facilityId);
  return [a.id, a.shipmentId, a.exceptionId ?? "", f?.name ?? "", f?.code ?? ""].some((v) => v.toLowerCase().includes(q));
}

/**
 * Client Component: owns search, filter and page state, and overlays any mock decisions made
 * this session so the queue agrees with the review page. Nothing here is persisted or sent anywhere.
 */
export function ApprovalList({
  items,
  facilities,
  scope,
}: {
  items: ApprovalRecord[];
  facilities: Facility[];
  scope: FacilityScope;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const overrides = useDecisionOverrides();
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<ApprovalDecisionStatus | "all">("all");
  const [risk, setRisk] = useState<ApprovalRisk | "all">("all");
  const [type, setType] = useState("all");
  const [page, setPage] = useState(1);

  const live = useMemo(() => items.map((a) => applyOverride(a, overrides)), [items, overrides]);
  const types = useMemo(() => [...new Set(items.map((a) => a.requestType))].sort(), [items]);
  const q = query.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      live.filter(
        (a) =>
          (status === "all" || a.status === status) &&
          (risk === "all" || a.risk === risk) &&
          (type === "all" || a.requestType === type) &&
          matches(a, q, facilities),
      ),
    [live, status, risk, type, q, facilities],
  );

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const rows = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);

  const count = (s: ApprovalDecisionStatus) => live.filter((a) => a.status === s).length;
  const isFiltered = q !== "" || status !== "all" || risk !== "all" || type !== "all";
  const clear = () => {
    setQuery("");
    setStatus("all");
    setRisk("all");
    setType("all");
    setPage(1);
  };
  const on = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setPage(1);
  };

  return (
    <div className="space-y-6">
      <section aria-label="Approval summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <StatTile label="Pending approvals" value={count("pending")} tone={count("pending") ? "warn" : "good"} />
        <StatTile
          label="High-risk approvals"
          value={live.filter((a) => a.status === "pending" && a.risk === "high").length}
          tone="bad"
          hint="Pending only"
        />
        <StatTile label="Approved" value={count("approved") + count("executed")} tone="good" hint="Including executed (mock)" />
        <StatTile label="Rejected" value={count("rejected")} />
        <StatTile label="Awaiting execution (mock)" value={count("approved")} hint="Approved, not yet executed" />
      </section>

      <div className="grid gap-3 rounded-xl border border-border bg-card p-4 shadow-xs sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative sm:col-span-2 lg:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => on(setQuery)(e.target.value)}
            placeholder="Search approval, shipment, exception or facility"
            aria-label="Search approvals by approval ID, shipment ID, exception ID or facility"
            className={`${controlClass} w-full pl-9 placeholder:text-muted-foreground`}
          />
        </div>
        <select value={status} onChange={(e) => on(setStatus)(e.target.value as ApprovalDecisionStatus | "all")} aria-label="Filter by status" className={controlClass}>
          <option value="all">All statuses</option>
          {statuses.map((s) => <option key={s} value={s}>{approvalDecisionMeta[s].label}</option>)}
        </select>
        <select value={risk} onChange={(e) => on(setRisk)(e.target.value as ApprovalRisk | "all")} aria-label="Filter by risk level" className={controlClass}>
          <option value="all">All risk levels</option>
          {risks.map((r) => <option key={r} value={r}>{riskMeta[r].label}</option>)}
        </select>
        <select value={type} onChange={(e) => on(setType)(e.target.value)} aria-label="Filter by request type" className={controlClass}>
          <option value="all">All request types</option>
          {types.map((t) => <option key={t} value={t}>{t}</option>)}
        </select>
        <select
          value={scope ?? "all"}
          onChange={(e) => router.replace(withFacility(pathname, e.target.value))}
          aria-label="Filter by facility"
          className={`${controlClass} lg:col-span-2`}
        >
          {facilities.map((f) => (
            <option key={f.id} value={f.id}>{f.id === "all" ? "All facilities" : `${f.code} · ${f.name}`}</option>
          ))}
        </select>
        <div className="sm:col-span-2 lg:col-span-3">
          <button type="button" onClick={clear} disabled={!isFiltered} className={secondaryButtonClass}>
            <X className="size-4" aria-hidden /> Clear filters
          </button>
        </div>
      </div>

      <Panel
        title="Approval requests"
        description="Pending requests first, then by request time"
        aside={
          <span className="text-xs text-muted-foreground" aria-live="polite">
            {filtered.length} of {live.length} approvals
          </span>
        }
      >
        {rows.length > 0 ? (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[1240px] text-left text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/60 text-xs uppercase tracking-wide text-muted-foreground">
                    <th scope="col" className={thClass}>Approval</th>
                    <th scope="col" className={thClass}>Request type</th>
                    <th scope="col" className={thClass}>Shipment</th>
                    <th scope="col" className={thClass}>Exception</th>
                    <th scope="col" className={thClass}>Facility</th>
                    <th scope="col" className={thClass}>Initiated by</th>
                    <th scope="col" className={thClass}>Requested action</th>
                    <th scope="col" className={thClass}>Risk</th>
                    <th scope="col" className={thClass}>Requested</th>
                    <th scope="col" className={thClass}>Status</th>
                    <th scope="col" className={thClass}><span className="sr-only">Review</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {rows.map((a) => (
                    <tr key={a.id} className="align-top transition-colors hover:bg-muted/40">
                      <th scope="row" className="px-4 py-3 text-left"><ApprovalLink id={a.id} scope={scope} /></th>
                      <td className="px-4 py-3 font-medium">{a.requestType}</td>
                      <td className="px-4 py-3"><ShipmentLink id={a.shipmentId} /></td>
                      <td className="px-4 py-3">
                        {a.exceptionId ? <ExceptionLink id={a.exceptionId} scope={scope} /> : <span className="text-muted-foreground">None</span>}
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{facilityCode(facilities, a.facilityId)}</td>
                      <td className="px-4 py-3 text-muted-foreground">{a.initiatedBy}</td>
                      <td className="max-w-72 px-4 py-3 text-muted-foreground">{a.requestedAction}</td>
                      <td className="px-4 py-3"><RiskBadge risk={a.risk} /></td>
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums">{formatDateTime(a.requestedAt)}</td>
                      <td className="px-4 py-3"><ApprovalDecisionBadge status={a.status} /></td>
                      <td className="px-4 py-3 text-right">
                        <Link href={withFacility(`/operations/approvals/${a.id}`, scope)} className={secondaryButtonClass}>
                          {a.status === "pending" ? "Review" : "View"}
                          <span className="sr-only"> {a.id}</span>
                        </Link>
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
            title="No approvals match"
            description={
              items.length === 0
                ? "There are no approval requests for the selected facility."
                : "Try a different ID, shipment, exception or facility, or clear the filters."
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

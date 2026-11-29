"use client";

import { useMemo, useState } from "react";
import { Check, FlaskConical, RotateCcw, X } from "lucide-react";
import type { Facility, FleetSchedulingSnapshot, SchedulingRecommendation, VehicleStatus } from "@/types/operations";
import { cn } from "@/lib/utils";
import { SeverityBadge } from "./badges";
import {
  ShipmentLink,
  StatTile,
  UtilizationBar,
  VehicleStatusBadge,
  controlClass,
  primaryButtonClass,
  secondaryButtonClass,
  thClass,
} from "./facility-shared";
import { Panel } from "./panel";

type Decision = "accepted" | "rejected";

const impactText = (r: SchedulingRecommendation) =>
  r.impactMinutes > 0 ? `~${r.impactMinutes} min potential saving` : "No time impact estimated";

/**
 * Client Component. Accept/reject decisions are held in React state only: nothing is sent
 * anywhere, nothing is persisted, and a reload restores the original recommendations.
 */
export function FleetScheduling({ snapshot, facilities }: { snapshot: FleetSchedulingSnapshot; facilities: Facility[] }) {
  const [decisions, setDecisions] = useState<Record<string, Decision>>({});
  const [message, setMessage] = useState("");
  const [statusFilter, setStatusFilter] = useState<VehicleStatus | "all">("all");

  const codeOf = (id: string) => facilities.find((f) => f.id === id)?.code ?? id;
  const showFacility = snapshot.scope === "all";

  // Vehicles with an accepted (mock) recommendation are shown as having a proposed assignment.
  const proposed = useMemo(() => {
    const map = new Map<string, SchedulingRecommendation>();
    for (const r of snapshot.recommendations) if (decisions[r.id] === "accepted") map.set(r.vehicleId, r);
    return map;
  }, [snapshot.recommendations, decisions]);

  const summary = useMemo(() => {
    const vs = snapshot.vehicles;
    const available = vs.filter((v) => v.status === "available");
    const assigned = vs.filter((v) => v.status === "assigned");
    const avgUtil = assigned.length
      ? Math.round(assigned.reduce((n, v) => n + v.utilizationPct, 0) / assigned.length)
      : 0;
    return {
      total: vs.length,
      available: available.length - available.filter((v) => proposed.has(v.id)).length,
      assigned: assigned.length,
      maintenance: vs.filter((v) => v.status === "maintenance").length,
      avgUtil,
    };
  }, [snapshot.vehicles, proposed]);

  const decide = (r: SchedulingRecommendation, decision: Decision) => {
    setDecisions((d) => ({ ...d, [r.id]: decision }));
    setMessage(
      decision === "accepted"
        ? `Illustrative only: ${r.vehicleId} marked as proposed for ${r.shipmentId} in this browser session. No fleet assignment was made.`
        : `Illustrative only: recommendation ${r.id} dismissed in this browser session. Nothing was sent.`,
    );
  };
  const undo = (r: SchedulingRecommendation) => {
    setDecisions((d) => {
      const next = { ...d };
      delete next[r.id];
      return next;
    });
    setMessage(`Recommendation ${r.id} restored to pending.`);
  };

  const vehicles = snapshot.vehicles.filter((v) => statusFilter === "all" || v.status === statusFilter);
  const pending = snapshot.recommendations.filter((r) => !decisions[r.id]).length;

  return (
    <div className="space-y-6">
      <div
        role="note"
        className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900"
      >
        <FlaskConical className="mt-0.5 size-4 shrink-0" aria-hidden />
        <p>
          <span className="font-medium">Illustrative actions.</span> Accepting or rejecting a recommendation only
          changes this page&apos;s in-memory state. It does not assign a vehicle, notify a carrier or call any backend.
        </p>
      </div>

      <div role="status" aria-live="polite" className={cn(message ? "rounded-lg border border-border bg-card px-4 py-2.5 text-sm" : "sr-only")}>
        {message}
      </div>

      <section aria-label="Fleet availability" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="Vehicles in scope" value={summary.total} hint="Mock fleet records" />
        <StatTile label="Available" value={summary.available} hint={proposed.size ? `${proposed.size} proposed (mock)` : "Ready to assign"} tone="good" />
        <StatTile label="Assigned" value={summary.assigned} hint={`Avg. capacity used ${summary.avgUtil}%`} />
        <StatTile label="In maintenance" value={summary.maintenance} tone={summary.maintenance ? "warn" : "default"} />
      </section>

      <Panel
        title="Scheduling recommendations"
        description="Illustrative suggestions generated from mock dock, queue and fleet data"
        aside={<span className="text-xs text-muted-foreground">{pending} pending</span>}
      >
        {snapshot.recommendations.length > 0 ? (
          <ul className="divide-y divide-border">
            {snapshot.recommendations.map((r) => {
              const decision = decisions[r.id];
              return (
                <li key={r.id} className="space-y-3 px-5 py-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-medium">{r.title}</h3>
                    <SeverityBadge severity={r.priority} />
                    <span className="font-mono text-xs text-muted-foreground">{r.id}</span>
                    {showFacility && (
                      <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-muted-foreground">{codeOf(r.facilityId)}</span>
                    )}
                    {decision && (
                      <span
                        className={cn(
                          "rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset",
                          decision === "accepted"
                            ? "bg-emerald-50 text-emerald-800 ring-emerald-200"
                            : "bg-slate-100 text-slate-700 ring-slate-300",
                        )}
                      >
                        {decision === "accepted" ? "Accepted (mock)" : "Rejected (mock)"}
                      </span>
                    )}
                  </div>
                  <dl className="grid gap-x-6 gap-y-2 text-sm md:grid-cols-[auto_1fr]">
                    <dt className="text-muted-foreground">Proposed</dt>
                    <dd>
                      Vehicle <span className="font-mono">{r.vehicleId}</span> → shipment <ShipmentLink id={r.shipmentId} />
                    </dd>
                    <dt className="text-muted-foreground">Rationale</dt>
                    <dd>{r.rationale}</dd>
                    <dt className="text-muted-foreground">Potential impact</dt>
                    <dd>
                      {r.impact} <span className="text-muted-foreground">({impactText(r)})</span>
                    </dd>
                  </dl>
                  <div className="flex flex-wrap gap-2">
                    {decision ? (
                      <button type="button" onClick={() => undo(r)} className={secondaryButtonClass}>
                        <RotateCcw className="size-4" aria-hidden /> Undo
                      </button>
                    ) : (
                      <>
                        <button type="button" onClick={() => decide(r, "accepted")} className={primaryButtonClass}>
                          <Check className="size-4" aria-hidden /> Accept (mock)
                        </button>
                        <button type="button" onClick={() => decide(r, "rejected")} className={secondaryButtonClass}>
                          <X className="size-4" aria-hidden /> Reject (mock)
                        </button>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="px-5 py-8 text-sm text-muted-foreground">No recommendations for this scope in the mock data.</p>
        )}
      </Panel>

      <Panel
        title="Fleet"
        description="Vehicles, carriers, current assignments and capacity use"
        aside={
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as VehicleStatus | "all")}
            aria-label="Filter vehicles by status"
            className={`${controlClass} w-44`}
          >
            <option value="all">All vehicles</option>
            <option value="available">Available</option>
            <option value="assigned">Assigned</option>
            <option value="maintenance">Maintenance</option>
          </select>
        }
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/60 text-xs uppercase tracking-wide text-muted-foreground">
                <th scope="col" className={thClass}>Vehicle</th>
                <th scope="col" className={thClass}>Type</th>
                <th scope="col" className={thClass}>Carrier</th>
                {showFacility && <th scope="col" className={thClass}>Facility</th>}
                <th scope="col" className={thClass}>Status</th>
                <th scope="col" className={thClass}>Current assignment</th>
                <th scope="col" className={thClass}>Capacity used</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {vehicles.map((v) => {
                const p = proposed.get(v.id);
                return (
                  <tr key={v.id} className="align-top transition-colors hover:bg-muted/40">
                    <th scope="row" className="px-4 py-3 text-left font-mono text-[13px] font-medium">{v.id}</th>
                    <td className="px-4 py-3">
                      {v.type} <span className="text-xs text-muted-foreground">· {v.capacityTonnes} t</span>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{v.carrier}</td>
                    {showFacility && <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{codeOf(v.facilityId)}</td>}
                    <td className="px-4 py-3">
                      <VehicleStatusBadge status={v.status} label={p ? "Proposed (mock)" : undefined} />
                    </td>
                    <td className="px-4 py-3">
                      {v.currentAssignment ? (
                        <span className="flex flex-col">
                          <ShipmentLink id={v.currentAssignment.shipmentId} />
                          <span className="text-xs text-muted-foreground">{v.currentAssignment.summary}</span>
                        </span>
                      ) : p ? (
                        <span className="text-sm">
                          Proposed for <ShipmentLink id={p.shipmentId} />
                          <span className="block text-xs text-muted-foreground">Not a real assignment</span>
                        </span>
                      ) : (
                        <span className="text-muted-foreground">{v.status === "maintenance" ? "Out of service" : "Unassigned"}</span>
                      )}
                    </td>
                    <td className="w-48 px-4 py-3">
                      {v.status === "assigned" ? (
                        <div className="flex items-center gap-2">
                          <div className="flex-1"><UtilizationBar pct={v.utilizationPct} label={`${v.id} capacity used`} /></div>
                          <span className="w-9 text-right text-xs tabular-nums">{v.utilizationPct}%</span>
                        </div>
                      ) : (
                        <span className="text-muted-foreground">n/a</span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {vehicles.length === 0 && (
                <tr>
                  <td colSpan={showFacility ? 7 : 6} className="px-4 py-8 text-center text-muted-foreground">
                    No vehicles with this status.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}

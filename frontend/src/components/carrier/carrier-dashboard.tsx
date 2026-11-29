"use client";

import Link from "next/link";
import type { CarrierDashboardSnapshot, CarrierShipment } from "@/types/carrier";
import type { Kpi } from "@/types/operations";
import { formatDateTime, formatDuration } from "@/lib/format";
import { KpiCard } from "@/components/operations/kpi-card";
import { Panel } from "@/components/operations/panel";
import { StatusBadge } from "@/components/operations/badges";
import { EmptyState } from "@/components/operations/empty-state";
import { CheckCircle2 } from "lucide-react";
import { useLiveCarrierDashboard } from "@/lib/use-live-data";
import { ExceptionCell, linkClass } from "./carrier-shared";

function buildKpis(d: CarrierDashboardSnapshot): Kpi[] {
  return [
    { id: "active", title: "Assigned Shipments", value: String(d.totalAssignedShipments), caption: "Currently assigned to your drivers", trend: `${d.recentShipments.filter((s) => s.status === "in-transit").length} in transit`, tone: "blue" },
    { id: "active", title: "Active Drivers", value: `${d.activeDrivers} of ${d.totalDrivers}`, caption: "On route right now", trend: `${d.totalDrivers - d.activeDrivers} not driving`, tone: "teal" },
    { id: "on-time", title: "On-Time Delivery", value: `${d.onTimePct}%`, caption: "Rolling 30-day, all drivers", trend: "Weighted by deliveries", tone: "teal" },
    { id: "delayed", title: "Delayed Shipments", value: String(d.delayedShipments.length), caption: "Past ETA or running behind plan", trend: d.delayedShipments.length ? "Needs attention" : "All on plan", tone: "amber" },
    { id: "exceptions", title: "Pending Exceptions", value: String(d.pendingExceptions.length), caption: "Open on your shipments", trend: "Flagged by Operations or drivers", tone: "red" },
    { id: "active", title: "Fleet Availability", value: `${d.fleet.available} of ${d.fleet.total}`, caption: "Trucks ready to assign", trend: `${d.fleet.assigned} assigned · ${d.fleet.maintenance} in maintenance`, tone: "blue" },
  ];
}

function ShipmentRows({ items }: { items: CarrierShipment[] }) {
  return (
    <ul className="divide-y divide-border">
      {items.map((s) => (
        <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
          <div>
            <Link href="/carrier/shipments" className={`${linkClass} font-mono font-medium`}>{s.id}</Link>
            <p className="text-muted-foreground">{s.origin} to {s.destination} · {s.driverName}</p>
          </div>
          <div className="flex flex-col items-end gap-1">
            <StatusBadge status={s.status} />
            <span className="text-xs text-muted-foreground">
              {s.status === "delivered" ? (
                <>Delivered {s.actualEta ? formatDateTime(s.actualEta) : "(time not recorded)"} · last ETA {formatDateTime(s.eta)}</>
              ) : (
                <>
                  ETA {formatDateTime(s.eta)}
                  {s.delayMinutes > 0 && ` · ${formatDuration(s.delayMinutes)} late`}
                </>
              )}
            </span>
          </div>
        </li>
      ))}
    </ul>
  );
}

export function CarrierDashboard({ data: seedData }: { data: CarrierDashboardSnapshot }) {
  const data = useLiveCarrierDashboard(seedData);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{data.carrier.name}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Carrier dashboard as of {formatDateTime(data.asOf)}. All figures are illustrative mock data.
        </p>
      </div>

      <section aria-label="Key metrics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {buildKpis(data).map((k) => <KpiCard key={k.title} kpi={k} />)}
      </section>

      <div className="grid items-start gap-6 xl:grid-cols-3">
        <Panel
          title="Delayed shipments"
          description="Running behind the planned arrival"
          className="xl:col-span-2"
          aside={<Link href="/carrier/shipments" className={`${linkClass} text-sm font-medium`}>All shipments</Link>}
        >
          {data.delayedShipments.length === 0 ? (
            <EmptyState icon={CheckCircle2} title="No delayed shipments" description="Everything is tracking to plan." />
          ) : (
            <ShipmentRows items={data.delayedShipments} />
          )}
        </Panel>

        <Panel title="Fleet availability" description={`${data.fleet.total} trucks`}>
          <div className="space-y-3 px-5 py-4">
            {([
              ["Available", data.fleet.available, "bg-emerald-500"],
              ["Assigned", data.fleet.assigned, "bg-blue-500"],
              ["Maintenance", data.fleet.maintenance, "bg-slate-400"],
            ] as const).map(([label, count, bar]) => (
              <div key={label}>
                <div className="flex justify-between text-sm">
                  <span>{label}</span>
                  <span className="tabular-nums font-medium">{count}</span>
                </div>
                <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted" role="presentation">
                  <div className={`h-full rounded-full ${bar}`} style={{ width: `${(count / data.fleet.total) * 100}%` }} />
                </div>
              </div>
            ))}
            <Link href="/carrier/drivers" className={`${linkClass} inline-block pt-1 text-sm font-medium`}>View drivers and vehicles</Link>
          </div>
        </Panel>
      </div>

      <Panel title="Pending exceptions" description="Open issues on your shipments">
        {data.pendingExceptions.length === 0 ? (
          <EmptyState icon={CheckCircle2} title="No pending exceptions" description="Nothing needs your attention right now." />
        ) : (
          <ul className="divide-y divide-border">
            {data.pendingExceptions.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-3 px-5 py-3 text-sm">
                <span>
                  <span className="font-mono font-medium">{s.id}</span> · {s.driverName}
                </span>
                <ExceptionCell exception={s.exception} />
              </li>
            ))}
          </ul>
        )}
      </Panel>
    </div>
  );
}

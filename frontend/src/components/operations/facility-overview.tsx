import Link from "next/link";
import { Activity, BellRing, CheckCircle2, MapPin } from "lucide-react";
import type { FacilityOverview, FacilityOverviewSnapshot } from "@/types/operations";
import { formatDuration } from "@/lib/format";
import { withFacility } from "@/lib/facility-scope";
import { SeverityBadge } from "./badges";
import { StatTile, UtilizationBar } from "./facility-shared";
import { Panel } from "./panel";

function utilTone(pct: number) {
  return pct >= 85 ? "bad" : pct >= 70 ? "warn" : "good";
}

const linkClass =
  "inline-flex h-10 items-center rounded-lg border border-border bg-card px-3 text-sm font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 sm:h-8";

function FacilityCard({ o, selected }: { o: FacilityOverview; selected: boolean }) {
  const { facility: f } = o;
  return (
    <article className="flex flex-col rounded-xl border border-border bg-card p-5 shadow-xs" aria-label={f.name}>
      <header className="flex items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold leading-tight">{f.name}</h3>
          <p className="mt-0.5 inline-flex items-center gap-1 text-sm text-muted-foreground">
            <MapPin className="size-3.5" aria-hidden /> {f.location}
          </p>
        </div>
        <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs font-semibold text-muted-foreground">
          {f.code}
        </span>
      </header>

      <dl className="mt-4 grid grid-cols-3 gap-3 text-sm">
        <div>
          <dt className="text-xs text-muted-foreground">Inbound</dt>
          <dd className="text-lg font-semibold tabular-nums">{o.inboundShipments}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Outbound</dt>
          <dd className="text-lg font-semibold tabular-nums">{o.outboundShipments}</dd>
        </div>
        <div>
          <dt className="text-xs text-muted-foreground">Queue</dt>
          <dd className="text-lg font-semibold tabular-nums">{o.queueSize}</dd>
        </div>
      </dl>

      <div className="mt-4">
        <div className="mb-1.5 flex items-center justify-between text-sm">
          <span className="text-muted-foreground">Dock utilization</span>
          <span className="font-semibold tabular-nums">{o.utilizationPct}%</span>
        </div>
        <UtilizationBar pct={o.utilizationPct} label={`${f.name} dock utilization`} />
        <p className="mt-2 text-xs text-muted-foreground">
          {o.availableDocks} available · {o.occupiedDocks} occupied · {o.reservedDocks} reserved ·{" "}
          {o.maintenanceDocks} maintenance
        </p>
      </div>

      <p className="mt-3 text-xs text-muted-foreground">
        {o.alerts.length} alert{o.alerts.length === 1 ? "" : "s"}
        {o.longestWaitMinutes > 0 && ` · longest wait ${formatDuration(o.longestWaitMinutes)}`}
      </p>

      <div className="mt-4 flex flex-wrap gap-2 border-t border-border pt-4">
        {!selected && (
          <Link href={withFacility("/operations/facilities", f.id)} className={linkClass}>
            Focus on this facility
          </Link>
        )}
        <Link href={withFacility("/operations/facilities/docks", f.id)} className={linkClass}>
          View docks
        </Link>
      </div>
    </article>
  );
}

/** Server Component: renders a snapshot already scoped by the service. */
export function FacilityOverviewView({ snapshot }: { snapshot: FacilityOverviewSnapshot }) {
  const { aggregate: a, scope } = snapshot;
  const isAggregate = scope === "all";
  const visible = isAggregate ? snapshot.facilities : snapshot.facilities.filter((o) => o.facility.id === scope);
  const prefix = isAggregate ? "All facilities" : visible[0]?.facility.code;

  return (
    <div className="space-y-6">
      <section aria-label={`${prefix} totals`} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
        <StatTile label="Inbound shipments" value={a.inboundShipments} hint="Sample volume today" />
        <StatTile label="Outbound shipments" value={a.outboundShipments} hint="Sample volume today" />
        <StatTile label="Available docks" value={a.availableDocks} hint={`of ${a.totalDocks} total`} tone="good" />
        <StatTile label="Occupied docks" value={a.occupiedDocks} hint={`${a.reservedDocks} reserved · ${a.maintenanceDocks} in maintenance`} />
        <StatTile
          label="Dock utilization"
          value={`${a.utilizationPct}%`}
          hint="Occupied ÷ operable docks"
          tone={utilTone(a.utilizationPct)}
        />
        <StatTile
          label="Queue size"
          value={a.queueSize}
          hint={a.queueSize > 0 ? `Longest wait ${formatDuration(a.longestWaitMinutes)}` : "No vehicles waiting"}
          tone={a.queueSize > 0 ? "warn" : "good"}
        />
      </section>

      <section aria-labelledby="facility-list-heading">
        <h2 id="facility-list-heading" className="mb-3 text-base font-semibold">
          {isAggregate ? "Facilities" : "Selected facility"}
        </h2>
        <div className={isAggregate ? "grid gap-4 md:grid-cols-2 2xl:grid-cols-4" : "grid max-w-xl gap-4"}>
          {visible.map((o) => (
            <FacilityCard key={o.facility.id} o={o} selected={!isAggregate} />
          ))}
        </div>
      </section>

      <div className="grid items-start gap-6 xl:grid-cols-2">
        <Panel
          title="Operational alerts"
          description={isAggregate ? "Across all facilities, most severe first" : `For ${prefix}`}
          aside={<BellRing className="size-4 text-muted-foreground" aria-hidden />}
        >
          {snapshot.alerts.length > 0 ? (
            <ul className="divide-y divide-border">
              {snapshot.alerts.map((al) => {
                const code = snapshot.facilities.find((o) => o.facility.id === al.facilityId)?.facility.code;
                return (
                  <li key={al.id} className="flex flex-wrap items-start gap-x-3 gap-y-1 px-5 py-3 text-sm">
                    <SeverityBadge severity={al.severity} />
                    <span className="min-w-0 flex-1 basis-56">{al.message}</span>
                    {isAggregate && code && <span className="font-mono text-xs text-muted-foreground">{code}</span>}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="flex items-center gap-2 px-5 py-8 text-sm text-muted-foreground">
              <CheckCircle2 className="size-4 text-emerald-600" aria-hidden /> No alerts in this mock snapshot.
            </p>
          )}
        </Panel>

        <Panel
          title="Current facility activity"
          description="Summary derived from the mock dock and queue records"
          aside={<Activity className="size-4 text-muted-foreground" aria-hidden />}
        >
          <div className="divide-y divide-border">
            {visible.map((o) => (
              <div key={o.facility.id} className="px-5 py-3">
                {isAggregate && (
                  <p className="mb-1 text-sm font-medium">
                    {o.facility.name} <span className="font-mono text-xs text-muted-foreground">{o.facility.code}</span>
                  </p>
                )}
                <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground marker:text-border">
                  {o.activity.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </Panel>
      </div>
    </div>
  );
}

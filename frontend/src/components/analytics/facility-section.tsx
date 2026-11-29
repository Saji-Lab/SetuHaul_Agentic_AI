import { Building2 } from "lucide-react";
import type { FacilityIntelligence } from "@/types/analytics";
import { EmptyState } from "@/components/operations/empty-state";
import { Panel } from "@/components/operations/panel";
import { UtilizationBar } from "@/components/operations/facility-shared";
import { withFacility } from "@/lib/facility-scope";
import { formatDuration } from "@/lib/format";
import Link from "next/link";
import { CongestionBadge } from "./analytics-shared";

export function FacilitySection({ facilities, periodLabel }: { facilities: FacilityIntelligence[]; periodLabel: string }) {
  return (
    <Panel
      title="Facility intelligence"
      description={`Dock, queue and inbound performance by facility for ${periodLabel}.`}
    >
      {facilities.length === 0 ? (
        <EmptyState icon={Building2} title="No facility activity" description="No facility handled shipments for this combination of filters." />
      ) : (
        <>
          <ul className="grid gap-4 p-5 md:grid-cols-2 xl:grid-cols-4">
            {facilities.map((f) => (
              <li key={f.facilityId} className="rounded-lg border border-border p-4">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold">{f.name}</p>
                    <p className="font-mono text-xs text-muted-foreground">{f.code}</p>
                  </div>
                  <CongestionBadge level={f.congestion} />
                </div>
                <div className="mt-4">
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="text-muted-foreground">Avg dock utilization</span>
                    <span className="font-medium tabular-nums">{f.dockUtilizationPct}%</span>
                  </div>
                  <UtilizationBar pct={f.dockUtilizationPct} label={`${f.name} average dock utilization`} />
                </div>
                <dl className="mt-4 grid grid-cols-2 gap-x-3 gap-y-3 text-sm">
                  <div>
                    <dt className="text-xs text-muted-foreground">Avg queue time</dt>
                    <dd className="font-medium tabular-nums">{formatDuration(f.avgQueueMinutes)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Avg unloading</dt>
                    <dd className="font-medium tabular-nums">{formatDuration(f.avgUnloadMinutes)}</dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Delayed inbound</dt>
                    <dd className="font-medium tabular-nums">
                      {f.delayedInbound}
                      <span className="text-xs font-normal text-muted-foreground"> of {f.inbound}</span>
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Yard queue now</dt>
                    <dd className="font-medium tabular-nums">{f.currentQueueSize} {f.currentQueueSize === 1 ? "vehicle" : "vehicles"}</dd>
                  </div>
                </dl>
                <Link
                  href={withFacility("/operations/facilities/docks", f.facilityId)}
                  className="mt-4 inline-block rounded text-xs font-medium text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  Open dock monitoring
                </Link>
              </li>
            ))}
          </ul>
          <p className="border-t border-border px-5 py-2.5 text-xs text-muted-foreground">
            Congestion is High at 85%+ dock utilization or 45+ min average queue, Elevated at 75%+ or 35+ min. Dock
            utilization belongs to the facility and ignores the carrier filter; the other figures follow it. &ldquo;Yard queue now&rdquo; is
            the existing dock monitor snapshot.
          </p>
        </>
      )}
    </Panel>
  );
}

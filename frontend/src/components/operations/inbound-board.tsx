"use client";

import Link from "next/link";
import { Ban, CircleCheck, Clock, Hourglass, Truck, type LucideIcon } from "lucide-react";
import type { InboundShipment, InboundStage } from "@/types/operations";
import { formatDateTime } from "@/lib/format";
import { useLiveInbound } from "@/lib/use-live-data";
import { cn } from "@/lib/utils";
import { StatusBadge } from "./badges";
import { EmptyState } from "./empty-state";
import { EtaCell } from "./eta-cell";
import { Panel } from "./panel";

const stages: {
  id: InboundStage;
  title: string;
  description: string;
  icon: LucideIcon;
  tone: string;
}[] = [
  { id: "expected", title: "Expected", description: "On the way and tracking to plan", icon: Truck, tone: "text-blue-700 bg-blue-50" },
  { id: "arrived", title: "Arrived", description: "On site, not yet assigned to a dock", icon: CircleCheck, tone: "text-emerald-700 bg-emerald-50" },
  { id: "awaiting-unloading", title: "Awaiting unloading", description: "On site and waiting to be unloaded", icon: Hourglass, tone: "text-violet-700 bg-violet-50" },
  { id: "delayed", title: "Delayed", description: "Running behind the planned ETA", icon: Clock, tone: "text-amber-700 bg-amber-50" },
];

function StageTable({ items, stage }: { items: InboundShipment[]; stage: InboundStage }) {
  const onSite = stage === "arrived" || stage === "awaiting-unloading";
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[820px] text-left text-sm">
        <thead>
          <tr className="border-b border-border bg-muted/60 text-xs uppercase tracking-wide text-muted-foreground">
            {["Shipment ID", "Origin", "Destination", "Carrier", "Status", onSite ? "Arrived at gate" : "Current ETA", "Note"].map((h) => (
              <th key={h} scope="col" className="whitespace-nowrap px-5 py-2.5 font-medium">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {items.map(({ shipment: s, arrivedAt, note }) => (
            <tr key={s.id} className="transition-colors hover:bg-muted/40">
              <th scope="row" className="px-5 py-3 text-left font-mono text-[13px] font-medium">
                <Link
                  href={`/operations/shipments/${s.id}`}
                  className="rounded text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  {s.id}
                </Link>
              </th>
              <td className="px-5 py-3">{s.origin}</td>
              <td className="px-5 py-3">{s.destination}</td>
              <td className="px-5 py-3 text-muted-foreground">{s.carrier}</td>
              <td className="px-5 py-3"><StatusBadge status={s.status} /></td>
              <td className="px-5 py-3">
                {onSite && arrivedAt ? (
                  <span className="whitespace-nowrap tabular-nums">{formatDateTime(arrivedAt)}</span>
                ) : (
                  <EtaCell planned={s.plannedEta} eta={s.eta} />
                )}
              </td>
              <td className="px-5 py-3 text-muted-foreground">{note}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Board of summary tiles plus one table per inbound stage. Stages follow the shared shipment state. */
export function InboundBoard({ items: seedItems }: { items: InboundShipment[] }) {
  const items = useLiveInbound(seedItems);
  const byStage = (id: InboundStage) => items.filter((i) => i.stage === id);

  return (
    <div className="space-y-6">
      <section aria-label="Inbound summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {stages.map(({ id, title, description, icon: Icon, tone }) => (
          <a
            key={id}
            href={`#inbound-${id}`}
            className="flex items-start gap-3 rounded-xl border border-border bg-card p-4 shadow-xs outline-none hover:bg-muted/40 focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-lg", tone)}>
              <Icon className="size-[18px]" aria-hidden />
            </span>
            <span>
              <span className="block text-2xl font-semibold tabular-nums">{byStage(id).length}</span>
              <span className="block text-sm font-medium">{title}</span>
              <span className="block text-xs text-muted-foreground">{description}</span>
            </span>
          </a>
        ))}
      </section>

      {stages.map(({ id, title, description }) => {
        const rows = byStage(id);
        return (
          <div key={id} id={`inbound-${id}`} className="scroll-mt-20">
            <Panel
              title={title}
              description={description}
              aside={<span className="text-xs text-muted-foreground">{rows.length} shipments</span>}
            >
              {rows.length > 0 ? (
                <StageTable items={rows} stage={id} />
              ) : (
                <EmptyState icon={Ban} title={`No ${title.toLowerCase()} shipments`} description="Nothing to show in this stage in the sample data." />
              )}
            </Panel>
          </div>
        );
      })}
    </div>
  );
}

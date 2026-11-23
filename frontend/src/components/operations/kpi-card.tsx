import { Activity, AlertOctagon, Clock, Truck, type LucideIcon } from "lucide-react";
import type { Kpi } from "@/types/operations";
import { cn } from "@/lib/utils";

const icons: Record<string, LucideIcon> = {
  active: Truck,
  "on-time": Activity,
  delayed: Clock,
  exceptions: AlertOctagon,
};

const tones: Record<Kpi["tone"], { icon: string; bar: string }> = {
  teal: { icon: "bg-teal-50 text-teal-700", bar: "bg-teal-500" },
  blue: { icon: "bg-blue-50 text-blue-700", bar: "bg-blue-500" },
  amber: { icon: "bg-amber-50 text-amber-700", bar: "bg-amber-500" },
  red: { icon: "bg-red-50 text-red-700", bar: "bg-red-500" },
};

export function KpiCard({ kpi }: { kpi: Kpi }) {
  const Icon = icons[kpi.id] ?? Activity;
  const tone = tones[kpi.tone];

  return (
    <div className="relative overflow-hidden rounded-xl border border-border bg-card p-5 shadow-xs">
      <span className={cn("absolute inset-x-0 top-0 h-0.5", tone.bar)} aria-hidden />
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-muted-foreground">{kpi.title}</p>
        <span className={cn("flex size-9 items-center justify-center rounded-lg", tone.icon)}>
          <Icon className="size-[18px]" />
        </span>
      </div>
      <p className="mt-3 text-3xl font-semibold tracking-tight text-foreground tabular-nums">
        {kpi.value}
      </p>
      <p className="mt-1 text-sm text-muted-foreground">{kpi.caption}</p>
      <p className="mt-3 border-t border-border pt-3 text-xs font-medium text-foreground/70">
        {kpi.trend}
      </p>
    </div>
  );
}

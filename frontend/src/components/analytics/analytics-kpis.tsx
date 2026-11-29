import { ArrowDownRight, ArrowUpRight, Clock, Gauge, Minus, Package, ShieldCheck, Timer, Truck, type LucideIcon } from "lucide-react";
import type { AnalyticsKpi, AnalyticsKpiId } from "@/types/analytics";
import { cn } from "@/lib/utils";
import { formatValue } from "./chart-utils";

const icons: Record<AnalyticsKpiId, LucideIcon> = {
  shipments: Package,
  "on-time": Truck,
  delayed: Clock,
  sla: ShieldCheck,
  "avg-delay": Timer,
  "dock-utilization": Gauge,
};

const sentimentStyle = {
  positive: { text: "text-emerald-700", chip: "bg-emerald-50", word: "Improving", bar: "bg-teal-500" },
  negative: { text: "text-red-700", chip: "bg-red-50", word: "Worsening", bar: "bg-amber-500" },
  neutral: { text: "text-slate-600", chip: "bg-slate-100", word: "Not judged / steady", bar: "bg-blue-500" },
} as const;

function formatChange(kpi: AnalyticsKpi): string {
  const sign = kpi.change > 0 ? "+" : kpi.change < 0 ? "−" : "";
  const n = Math.abs(kpi.change).toFixed(1);
  return kpi.changeKind === "pts" ? `${sign}${n} pts` : `${sign}${n}%`;
}

function KpiTile({ kpi, previousLabel }: { kpi: AnalyticsKpi; previousLabel: string }) {
  const Icon = icons[kpi.id];
  const s = sentimentStyle[kpi.sentiment];
  const Arrow = Math.abs(kpi.change) < 0.05 ? Minus : kpi.change > 0 ? ArrowUpRight : ArrowDownRight;
  return (
    <div className="relative overflow-hidden rounded-xl border border-border bg-card p-5 shadow-xs">
      <span className={cn("absolute inset-x-0 top-0 h-0.5", s.bar)} aria-hidden />
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-medium text-muted-foreground">{kpi.label}</p>
        <span className="flex size-9 items-center justify-center rounded-lg bg-teal-50 text-teal-700">
          <Icon className="size-[18px]" aria-hidden />
        </span>
      </div>
      <p className="mt-3 text-3xl font-semibold tracking-tight tabular-nums">{formatValue(kpi.unit, kpi.value)}</p>
      <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold", s.chip, s.text)}>
          <Arrow className="size-3.5" aria-hidden />
          {formatChange(kpi)}
          <span className="sr-only"> — {s.word}</span>
        </span>
        <span className="text-xs text-muted-foreground">
          vs {formatValue(kpi.unit, kpi.previous)} ({previousLabel})
        </span>
      </p>
      <p className="mt-3 border-t border-border pt-3 text-xs text-muted-foreground">{kpi.description}</p>
    </div>
  );
}

export function AnalyticsKpis({ kpis, previousLabel }: { kpis: AnalyticsKpi[]; previousLabel: string }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {kpis.map((k) => (
        <KpiTile key={k.id} kpi={k} previousLabel={previousLabel} />
      ))}
    </div>
  );
}

import { FlaskConical } from "lucide-react";
import type { CongestionLevel, PerformanceRating, RiskCategory } from "@/types/analytics";
import { Panel } from "@/components/operations/panel";
import { cn } from "@/lib/utils";
import type { ChartTone } from "./chart-utils";

const badgeBase =
  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset whitespace-nowrap";

/** Marks content that is illustrative or simulated rather than a real record or model output. */
export function SimulatedBadge({ children = "Simulated" }: { children?: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2.5 py-0.5 text-xs font-medium text-violet-800 ring-1 ring-inset ring-violet-200">
      <FlaskConical className="size-3" aria-hidden />
      {children}
    </span>
  );
}

export function SectionHeading({
  id,
  title,
  description,
  badge,
}: {
  id: string;
  title: string;
  description: string;
  badge?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-2">
      <div>
        <h2 id={id} className="text-lg font-semibold tracking-tight">
          {title}
        </h2>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      {badge}
    </div>
  );
}

export interface DataTable {
  columns: string[];
  rows: (string | number)[][];
}

/** A Panel holding one chart plus a collapsible data table, the text equivalent of the chart. */
export function ChartCard({
  title,
  description,
  aside,
  table,
  className,
  children,
}: {
  title: string;
  description?: string;
  aside?: React.ReactNode;
  table: DataTable;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <Panel title={title} description={description} aside={aside} className={cn("min-w-0", className)}>
      <div className="min-w-0 px-3 py-4 sm:px-5">{children}</div>
      <details className="group border-t border-border px-5 py-2.5 text-sm">
        <summary className="cursor-pointer rounded text-xs font-medium text-muted-foreground outline-none select-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50">
          View data as table
        </summary>
        <div className="mt-2 max-h-64 overflow-auto rounded-lg border border-border">
          <table className="w-full text-left text-xs">
            <caption className="sr-only">{title}</caption>
            <thead className="sticky top-0 bg-muted text-muted-foreground">
              <tr>
                {table.columns.map((c) => (
                  <th key={c} scope="col" className="whitespace-nowrap px-3 py-1.5 font-medium">
                    {c}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border tabular-nums">
              {table.rows.map((r, i) => (
                <tr key={i}>
                  {r.map((cell, ci) => (
                    <td key={ci} className="whitespace-nowrap px-3 py-1.5">
                      {cell}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </Panel>
  );
}

export const riskMeta: Record<RiskCategory, { label: string; badge: string; tone: ChartTone }> = {
  low: { label: "Low", badge: "bg-emerald-50 text-emerald-800 ring-emerald-200", tone: "emerald" },
  medium: { label: "Medium", badge: "bg-amber-50 text-amber-800 ring-amber-200", tone: "amber" },
  high: { label: "High", badge: "bg-orange-50 text-orange-800 ring-orange-200", tone: "orange" },
  critical: { label: "Critical", badge: "bg-red-50 text-red-800 ring-red-200", tone: "red" },
};

export function RiskBadge({ category }: { category: RiskCategory }) {
  return <span className={cn(badgeBase, riskMeta[category].badge)}>{riskMeta[category].label}</span>;
}

export const ratingMeta: Record<PerformanceRating, { label: string; badge: string; dot: string }> = {
  excellent: { label: "Excellent", badge: "bg-emerald-50 text-emerald-800 ring-emerald-200", dot: "bg-emerald-500" },
  good: { label: "Good", badge: "bg-teal-50 text-teal-800 ring-teal-200", dot: "bg-teal-500" },
  watch: { label: "Watch", badge: "bg-amber-50 text-amber-800 ring-amber-200", dot: "bg-amber-500" },
  "at-risk": { label: "At risk", badge: "bg-red-50 text-red-800 ring-red-200", dot: "bg-red-500" },
};

export function RatingBadge({ rating }: { rating: PerformanceRating }) {
  const m = ratingMeta[rating];
  return (
    <span className={cn(badgeBase, m.badge)}>
      <span className={cn("size-1.5 rounded-full", m.dot)} aria-hidden />
      {m.label}
    </span>
  );
}

export const congestionMeta: Record<CongestionLevel, { label: string; badge: string }> = {
  normal: { label: "Normal", badge: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
  elevated: { label: "Elevated", badge: "bg-amber-50 text-amber-800 ring-amber-200" },
  high: { label: "High congestion", badge: "bg-red-50 text-red-800 ring-red-200" },
};

export function CongestionBadge({ level }: { level: CongestionLevel }) {
  return <span className={cn(badgeBase, congestionMeta[level].badge)}>{congestionMeta[level].label}</span>;
}

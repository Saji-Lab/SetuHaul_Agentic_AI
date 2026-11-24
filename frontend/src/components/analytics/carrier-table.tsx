"use client";

import { useMemo, useState } from "react";
import { ArrowDown, ArrowUp, ArrowUpDown, Truck } from "lucide-react";
import type { CarrierPerformance } from "@/types/analytics";
import { EmptyState } from "@/components/operations/empty-state";
import { Panel } from "@/components/operations/panel";
import { formatDuration } from "@/lib/format";
import { cn } from "@/lib/utils";
import { RatingBadge } from "./analytics-shared";

type SortKey = "carrier" | "shipments" | "onTimePct" | "avgDelayMinutes" | "slaPct" | "rating";
type Dir = "asc" | "desc";

const ratingRank = { excellent: 3, good: 2, watch: 1, "at-risk": 0 } as const;

const columns: { key: SortKey; label: string; align?: "right"; firstDir: Dir }[] = [
  { key: "carrier", label: "Carrier", firstDir: "asc" },
  { key: "shipments", label: "Shipments", align: "right", firstDir: "desc" },
  { key: "onTimePct", label: "On-time %", align: "right", firstDir: "desc" },
  { key: "avgDelayMinutes", label: "Avg delay", align: "right", firstDir: "asc" },
  { key: "slaPct", label: "SLA compliance", align: "right", firstDir: "desc" },
  { key: "rating", label: "Performance", firstDir: "desc" },
];

export function CarrierTable({ carriers, periodLabel }: { carriers: CarrierPerformance[]; periodLabel: string }) {
  const [sort, setSort] = useState<{ key: SortKey; dir: Dir }>({ key: "shipments", dir: "desc" });

  const sorted = useMemo(() => {
    const value = (c: CarrierPerformance) => (sort.key === "rating" ? ratingRank[c.rating] : c[sort.key]);
    return [...carriers].sort((a, b) => {
      const av = value(a);
      const bv = value(b);
      const cmp = typeof av === "string" ? av.localeCompare(bv as string) : (av as number) - (bv as number);
      return (sort.dir === "asc" ? cmp : -cmp) || a.carrier.localeCompare(b.carrier);
    });
  }, [carriers, sort]);

  const toggle = (key: SortKey, firstDir: Dir) =>
    setSort((s) => (s.key === key ? { key, dir: s.dir === "asc" ? "desc" : "asc" } : { key, dir: firstDir }));

  return (
    <Panel title="Carrier performance" description={`Carrier comparison for ${periodLabel}. Select a column heading to sort.`}>
      {sorted.length === 0 ? (
        <EmptyState icon={Truck} title="No carrier activity" description="No carrier moved shipments for this combination of filters." />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[44rem] text-left text-sm">
            <caption className="sr-only">Carrier performance, sortable by column</caption>
            <thead className="border-b border-border bg-muted/50 text-xs text-muted-foreground">
              <tr>
                {columns.map((c) => {
                  const active = sort.key === c.key;
                  const Icon = !active ? ArrowUpDown : sort.dir === "asc" ? ArrowUp : ArrowDown;
                  return (
                    <th
                      key={c.key}
                      scope="col"
                      aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}
                      className={cn("whitespace-nowrap px-4 py-2.5 font-medium", c.align === "right" && "text-right")}
                    >
                      <button
                        type="button"
                        onClick={() => toggle(c.key, c.firstDir)}
                        className={cn(
                          "inline-flex items-center gap-1 rounded font-medium outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
                          active && "text-foreground",
                        )}
                      >
                        {c.label}
                        <Icon className="size-3.5" aria-hidden />
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-border tabular-nums">
              {sorted.map((c) => (
                <tr key={c.carrier}>
                  <th scope="row" className="whitespace-nowrap px-4 py-3 font-medium">{c.carrier}</th>
                  <td className="px-4 py-3 text-right">{c.shipments.toLocaleString("en-US")}</td>
                  <td className="px-4 py-3 text-right">
                    {c.onTimePct}%
                    {c.onTimeChangePts !== null && (
                      <span className={cn("ml-1.5 text-xs", c.onTimeChangePts > 0.05 ? "text-emerald-700" : c.onTimeChangePts < -0.05 ? "text-red-700" : "text-muted-foreground")}>
                        {c.onTimeChangePts > 0 ? "+" : c.onTimeChangePts < 0 ? "−" : ""}
                        {Math.abs(c.onTimeChangePts).toFixed(1)}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">{c.avgDelayMinutes > 0 ? formatDuration(c.avgDelayMinutes) : "—"}</td>
                  <td className="px-4 py-3 text-right">{c.slaPct}%</td>
                  <td className="px-4 py-3"><RatingBadge rating={c.rating} /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="border-t border-border px-4 py-2.5 text-xs text-muted-foreground">
            Small figure beside on-time % is the change in percentage points vs the previous period. Performance combines
            on-time rate and SLA compliance: Excellent ≥95% on time and ≥97.5% SLA, Good ≥93%, Watch ≥90%, otherwise At risk.
          </p>
        </div>
      )}
    </Panel>
  );
}

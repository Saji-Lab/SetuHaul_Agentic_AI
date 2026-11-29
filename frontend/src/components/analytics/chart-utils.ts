import { formatDuration } from "@/lib/format";

export type ChartUnit = "count" | "percent" | "currency" | "minutes";
export type ChartTone = "teal" | "blue" | "amber" | "red" | "slate" | "violet" | "emerald" | "orange";

/** Full class strings so Tailwind can see them. */
export const toneClasses: Record<ChartTone, { fill: string; stroke: string; bg: string }> = {
  teal: { fill: "fill-teal-600", stroke: "stroke-teal-600", bg: "bg-teal-600" },
  blue: { fill: "fill-blue-600", stroke: "stroke-blue-600", bg: "bg-blue-600" },
  amber: { fill: "fill-amber-500", stroke: "stroke-amber-500", bg: "bg-amber-500" },
  red: { fill: "fill-red-500", stroke: "stroke-red-500", bg: "bg-red-500" },
  slate: { fill: "fill-slate-400", stroke: "stroke-slate-400", bg: "bg-slate-400" },
  violet: { fill: "fill-violet-500", stroke: "stroke-violet-500", bg: "bg-violet-500" },
  orange: { fill: "fill-orange-500", stroke: "stroke-orange-500", bg: "bg-orange-500" },
  emerald: { fill: "fill-emerald-500", stroke: "stroke-emerald-500", bg: "bg-emerald-500" },
};

export interface ChartCategory {
  /** Short axis label. */
  label: string;
  /** Longer label for the tooltip and the data table. */
  title: string;
}

export interface ChartSeries {
  id: string;
  name: string;
  tone: ChartTone;
  values: (number | null)[];
  /** Optional per-bar tone override (e.g. risk colours in a histogram). */
  barTones?: ChartTone[];
}

export function formatValue(unit: ChartUnit, v: number | null): string {
  if (v === null) return "No data";
  switch (unit) {
    case "count":
      return Math.round(v).toLocaleString("en-US");
    case "percent":
      return `${Math.round(v * 10) / 10}%`;
    case "currency":
      return `$${Math.round(v).toLocaleString("en-US")}`;
    case "minutes":
      return formatDuration(v);
  }
}

/** Round-number axis ticks covering [min, max]. */
export function niceTicks(min: number, max: number, target = 4, integer = false): number[] {
  if (max <= min) max = min + 1;
  const rough = (max - min) / target;
  const pow = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * pow).find((s) => s >= rough && (!integer || Number.isInteger(s))) ?? 10 * pow;
  const ticks: number[] = [];
  for (let t = Math.floor(min / step) * step; ; t += step) {
    ticks.push(Math.round(t * 1000) / 1000);
    if (t >= max) break;
  }
  return ticks;
}

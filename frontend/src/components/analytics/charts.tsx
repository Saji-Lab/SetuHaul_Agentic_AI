"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";
import {
  formatValue,
  niceTicks,
  toneClasses,
  type ChartCategory,
  type ChartSeries,
  type ChartTone,
  type ChartUnit,
} from "./chart-utils";

// Small dependency-free SVG charts. They measure their container, so axes and labels stay at a readable
// size on mobile, show a tooltip on hover/focus, and move between points with the arrow keys. Each chart is
// paired with a data table (see ChartCard) as the accessible text equivalent.

const M = { top: 10, right: 14, bottom: 28, left: 46 };

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(640);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.max(260, Math.floor(entry.contentRect.width))));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, width] as const;
}

function Legend({ series }: { series: { id: string; name: string; tone: ChartTone }[] }) {
  if (series.length < 2) return null;
  return (
    <ul className="mb-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Legend">
      {series.map((s) => (
        <li key={s.id} className="inline-flex items-center gap-1.5">
          <span className={cn("size-2.5 rounded-sm", toneClasses[s.tone].bg)} aria-hidden />
          {s.name}
        </li>
      ))}
    </ul>
  );
}

interface TipRow {
  name: string;
  tone: ChartTone;
  text: string;
}

function Tooltip({ title, rows, x, width }: { title: string; rows: TipRow[]; x: number; width: number }) {
  const flip = x > width * 0.55;
  return (
    <div
      className="pointer-events-none absolute top-2 z-10 min-w-36 rounded-lg border border-border bg-popover px-3 py-2 text-xs shadow-md"
      style={flip ? { right: width - x + 10 } : { left: x + 10 }}
      role="status"
    >
      <p className="mb-1 font-semibold text-foreground">{title}</p>
      {rows.map((r) => (
        <p key={r.name} className="flex items-center justify-between gap-4">
          <span className="inline-flex items-center gap-1.5 text-muted-foreground">
            <span className={cn("size-2 rounded-sm", toneClasses[r.tone].bg)} aria-hidden />
            {r.name}
          </span>
          <span className="font-medium tabular-nums text-foreground">{r.text}</span>
        </p>
      ))}
    </div>
  );
}

const frameClass =
  "relative w-full min-w-0 rounded-lg outline-none focus-visible:ring-3 focus-visible:ring-ring/50";

function xLabelStride(count: number, plotWidth: number, labelWidth = 54) {
  return Math.max(1, Math.ceil(count / Math.max(1, Math.floor(plotWidth / labelWidth))));
}

function useActive(count: number, orientation: "x" | "y" = "x") {
  const [active, setActive] = useState<number | null>(null);
  const onKeyDown = (e: React.KeyboardEvent) => {
    const [prev, next] = orientation === "x" ? ["ArrowLeft", "ArrowRight"] : ["ArrowUp", "ArrowDown"];
    if (e.key === next) setActive((a) => (a === null ? 0 : Math.min(count - 1, a + 1)));
    else if (e.key === prev) setActive((a) => (a === null ? count - 1 : Math.max(0, a - 1)));
    else if (e.key === "Escape") setActive(null);
    else return;
    e.preventDefault();
  };
  return { active, setActive, onKeyDown };
}

interface CartesianProps {
  categories: ChartCategory[];
  series: ChartSeries[];
  unit: ChartUnit;
  /** Accessible summary of what the chart shows. */
  label: string;
  height?: number;
}

// ---------------------------------------------------------------- line chart

export function LineChart({
  categories,
  series,
  unit,
  label,
  height = 240,
  yMin,
  yMax,
}: CartesianProps & { yMin?: number; yMax?: number }) {
  const [ref, width] = useWidth();
  const n = categories.length;
  const { active, setActive, onKeyDown } = useActive(n);

  const all = series.flatMap((s) => s.values).filter((v): v is number => v !== null);
  if (all.length === 0) return null;
  const ticks = niceTicks(yMin ?? Math.min(...all) * 0.98, yMax ?? Math.max(...all) * 1.02, 4, unit === "count");
  const lo = ticks[0];
  const hi = ticks[ticks.length - 1];
  const plotW = width - M.left - M.right;
  const plotH = height - M.top - M.bottom;
  const x = (i: number) => M.left + (n === 1 ? plotW / 2 : (i * plotW) / (n - 1));
  const y = (v: number) => M.top + plotH - ((v - lo) / (hi - lo)) * plotH;
  const stride = xLabelStride(n, plotW);

  const path = (values: (number | null)[]) =>
    values.reduce<string>((d, v, i) => (v === null ? d : `${d}${d && values[i - 1] !== null && i > 0 ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`), "");

  const setFromPointer = (e: React.PointerEvent<SVGRectElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - box.left;
    setActive(Math.min(n - 1, Math.max(0, n === 1 ? 0 : Math.round((px / box.width) * (n - 1)))));
  };

  return (
    <div>
      <Legend series={series} />
      <div
        ref={ref}
        className={frameClass}
        tabIndex={0}
        role="group"
        aria-label={`${label}. Use the left and right arrow keys to inspect values.`}
        onKeyDown={onKeyDown}
        onBlur={() => setActive(null)}
        onPointerLeave={() => setActive(null)}
      >
        <svg width={width} height={height} role="img" aria-label={label} className="block overflow-visible">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={M.left} x2={width - M.right} y1={y(t)} y2={y(t)} className="stroke-border" />
              <text x={M.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-[11px] tabular-nums">
                {formatValue(unit, t)}
              </text>
            </g>
          ))}
          {categories.map((c, i) =>
            i % stride === 0 ? (
              <text key={c.title} x={x(i)} y={height - 8} textAnchor="middle" className="fill-muted-foreground text-[11px]">
                {c.label}
              </text>
            ) : null,
          )}
          {active !== null && <line x1={x(active)} x2={x(active)} y1={M.top} y2={M.top + plotH} className="stroke-slate-300" strokeDasharray="3 3" />}
          {series.map((s) => (
            <g key={s.id}>
              <path d={path(s.values)} fill="none" strokeWidth={2.25} strokeLinejoin="round" strokeLinecap="round" className={toneClasses[s.tone].stroke} />
              {s.values.map((v, i) =>
                v !== null && (n <= 31 || i === active) ? (
                  <circle key={i} cx={x(i)} cy={y(v)} r={i === active ? 5 : 2.75} className={cn(toneClasses[s.tone].fill, "stroke-white")} strokeWidth={1.5} />
                ) : null,
              )}
            </g>
          ))}
          <rect x={M.left} y={M.top} width={plotW} height={plotH} fill="transparent" onPointerMove={setFromPointer} onPointerDown={setFromPointer} />
        </svg>
        {active !== null && (
          <Tooltip
            title={categories[active].title}
            x={x(active)}
            width={width}
            rows={series.map((s) => ({ name: s.name, tone: s.tone, text: formatValue(unit, s.values[active]) }))}
          />
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- vertical bar chart

export function BarChart({
  categories,
  series,
  unit,
  label,
  height = 240,
  stacked = false,
  showTotal = false,
}: CartesianProps & { stacked?: boolean; showTotal?: boolean }) {
  const [ref, width] = useWidth();
  const n = categories.length;
  const { active, setActive, onKeyDown } = useActive(n);

  const totals = categories.map((_, i) =>
    stacked ? series.reduce((sum, s) => sum + (s.values[i] ?? 0), 0) : Math.max(0, ...series.map((s) => s.values[i] ?? 0)),
  );
  const ticks = niceTicks(0, Math.max(...totals, 1), 4, unit === "count");
  const hi = ticks[ticks.length - 1];
  const plotW = width - M.left - M.right;
  const plotH = height - M.top - M.bottom;
  const band = plotW / n;
  const groupW = Math.min(44, band * 0.72);
  const barW = stacked ? groupW : groupW / series.length;
  const y = (v: number) => M.top + plotH - (v / hi) * plotH;
  const bandX = (i: number) => M.left + i * band + band / 2;
  const stride = xLabelStride(n, plotW, 46);

  const setFromPointer = (e: React.PointerEvent<SVGRectElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    setActive(Math.min(n - 1, Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * n))));
  };

  return (
    <div>
      <Legend series={series} />
      <div
        ref={ref}
        className={frameClass}
        tabIndex={0}
        role="group"
        aria-label={`${label}. Use the left and right arrow keys to inspect values.`}
        onKeyDown={onKeyDown}
        onBlur={() => setActive(null)}
        onPointerLeave={() => setActive(null)}
      >
        <svg width={width} height={height} role="img" aria-label={label} className="block overflow-visible">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={M.left} x2={width - M.right} y1={y(t)} y2={y(t)} className="stroke-border" />
              <text x={M.left - 8} y={y(t)} dy="0.32em" textAnchor="end" className="fill-muted-foreground text-[11px] tabular-nums">
                {formatValue(unit, t)}
              </text>
            </g>
          ))}
          {active !== null && <rect x={M.left + active * band} y={M.top} width={band} height={plotH} className="fill-muted/70" />}
          {categories.map((c, i) => {
            let base = 0;
            return (
              <g key={c.title}>
                {series.map((s, si) => {
                  const v = s.values[i] ?? 0;
                  const top = stacked ? base + v : v;
                  const h = Math.max(0, y(stacked ? base : 0) - y(top));
                  const bx = stacked ? bandX(i) - groupW / 2 : bandX(i) - groupW / 2 + si * barW;
                  const by = y(top);
                  if (stacked) base += v;
                  const tone = s.barTones?.[i] ?? s.tone;
                  return h > 0 ? <rect key={s.id} x={bx} y={by} width={Math.max(1, barW - (stacked ? 0 : 1))} height={h} rx={2} className={toneClasses[tone].fill} /> : null;
                })}
                {i % stride === 0 && (
                  <text x={bandX(i)} y={height - 8} textAnchor="middle" className="fill-muted-foreground text-[11px]">
                    {c.label}
                  </text>
                )}
              </g>
            );
          })}
          <rect x={M.left} y={M.top} width={plotW} height={plotH} fill="transparent" onPointerMove={setFromPointer} onPointerDown={setFromPointer} />
        </svg>
        {active !== null && (
          <Tooltip
            title={categories[active].title}
            x={bandX(active)}
            width={width}
            rows={[
              ...series.map((s) => ({ name: s.name, tone: s.barTones?.[active] ?? s.tone, text: formatValue(unit, s.values[active] ?? 0) })),
              ...(showTotal ? [{ name: "Total", tone: "slate" as const, text: formatValue(unit, totals[active]) }] : []),
            ]}
          />
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- horizontal (stacked) bar chart

export interface HBarRow {
  label: string;
  /** Full text for the tooltip heading. */
  title: string;
  /** Extra tooltip lines that are not part of the bar. */
  notes?: string[];
  values: number[];
}

export function HBarChart({
  rows,
  segments,
  unit,
  label,
  xMax,
  highlight,
}: {
  rows: HBarRow[];
  segments: { id: string; name: string; tone: ChartTone }[];
  unit: ChartUnit;
  label: string;
  xMax?: number;
  /** Row index drawn at full strength while the others fade. */
  highlight?: number;
}) {
  const [ref, width] = useWidth();
  const { active, setActive, onKeyDown } = useActive(rows.length, "y");
  const rowH = 30;
  const labelW = width < 480 ? 104 : 150;
  const left = labelW + 8;
  const right = 16;
  const plotW = width - left - right;
  const top = 6;
  const height = top + rows.length * rowH + 26;
  const totals = rows.map((r) => r.values.reduce((a, b) => a + b, 0));
  const ticks = niceTicks(0, xMax ?? Math.max(...totals, 1), width < 480 ? 3 : 4);
  const hi = ticks[ticks.length - 1];
  const sx = (v: number) => left + (v / hi) * plotW;
  const maxChars = Math.floor(labelW / 6.4);
  const short = (s: string) => (s.length > maxChars ? `${s.slice(0, maxChars - 1)}…` : s);

  return (
    <div>
      <Legend series={segments.length > 1 ? segments : []} />
      <div
        ref={ref}
        className={frameClass}
        tabIndex={0}
        role="group"
        aria-label={`${label}. Use the up and down arrow keys to inspect values.`}
        onKeyDown={onKeyDown}
        onBlur={() => setActive(null)}
        onPointerLeave={() => setActive(null)}
      >
        <svg width={width} height={height} role="img" aria-label={label} className="block overflow-visible">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={sx(t)} x2={sx(t)} y1={top} y2={top + rows.length * rowH} className="stroke-border" />
              <text x={sx(t)} y={height - 8} textAnchor="middle" className="fill-muted-foreground text-[11px] tabular-nums">
                {formatValue(unit, t)}
              </text>
            </g>
          ))}
          {rows.map((r, ri) => {
            let acc = 0;
            const faded = highlight !== undefined && highlight !== ri;
            return (
              <g key={r.title} opacity={faded ? 0.45 : 1}>
                {active === ri && <rect x={0} y={top + ri * rowH} width={width} height={rowH} className="fill-muted/70" />}
                <text x={labelW} y={top + ri * rowH + rowH / 2} dy="0.32em" textAnchor="end" className="fill-foreground text-[12px]">
                  {short(r.label)}
                </text>
                {r.values.map((v, vi) => {
                  const x0 = sx(acc);
                  acc += v;
                  const w = sx(acc) - x0;
                  return w > 0 ? <rect key={segments[vi].id} x={x0} y={top + ri * rowH + 6} width={w} height={rowH - 12} rx={2} className={toneClasses[segments[vi].tone].fill} /> : null;
                })}
                <rect
                  x={0}
                  y={top + ri * rowH}
                  width={width}
                  height={rowH}
                  fill="transparent"
                  onPointerMove={() => setActive(ri)}
                  onPointerDown={() => setActive(ri)}
                />
              </g>
            );
          })}
        </svg>
        {active !== null && (
          <Tooltip
            title={rows[active].title}
            x={Math.min(sx(totals[active]), width * 0.5)}
            width={width}
            rows={[
              ...segments.map((s, i) => ({ name: s.name, tone: s.tone, text: formatValue(unit, rows[active].values[i]) })),
              ...(rows[active].notes ?? []).map((n) => ({ name: n, tone: "slate" as const, text: "" })),
            ]}
          />
        )}
      </div>
    </div>
  );
}

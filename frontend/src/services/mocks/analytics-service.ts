import type {
  AnalyticsFilters,
  AnalyticsKpi,
  AnalyticsService,
  AnalyticsSnapshot,
  CarrierPerformance,
  CongestionLevel,
  CostBreakdownRow,
  DelayHistogramBin,
  FacilityIntelligence,
  FleetEfficiency,
  PerformanceRating,
  PredictiveInsights,
  RiskCategory,
  TrendPoint,
  TrendSentiment,
} from "@/types/analytics";
import {
  APPOINTMENT_GRACE_MINUTES,
  LAST_DAY,
  carrierNames,
  currentQueueSize,
  dailyRecords,
  dayDate,
  dockUtilization,
  fleetVehicles,
  realFacilities,
  riskCategory,
  riskShipments,
  type DailyRecord,
} from "./mock-analytics";
import { MOCK_NOW } from "./mock-shipment-ops";

const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "2026-11-17" -> "Nov 17", parsed by hand so server and client agree. */
const shortDate = (iso: string) => {
  const [, m, d] = iso.split("-").map(Number);
  return `${months[m - 1]} ${d}`;
};

interface Agg {
  shipments: number;
  onTime: number;
  delayed: number;
  delayMinutes: number;
  slaMet: number;
  inbound: number;
  delayedInbound: number;
  queueMinutes: number;
  unloadMinutes: number;
  cost: number;
  fleetUtilWeighted: number;
}

function aggregate(records: DailyRecord[]): Agg {
  const a: Agg = { shipments: 0, onTime: 0, delayed: 0, delayMinutes: 0, slaMet: 0, inbound: 0, delayedInbound: 0, queueMinutes: 0, unloadMinutes: 0, cost: 0, fleetUtilWeighted: 0 };
  for (const r of records) {
    a.shipments += r.shipments;
    a.onTime += r.onTime;
    a.delayed += r.delayed;
    a.delayMinutes += r.delayMinutes;
    a.slaMet += r.slaMet;
    a.inbound += r.inbound;
    a.delayedInbound += r.delayedInbound;
    a.queueMinutes += r.queueMinutes;
    a.unloadMinutes += r.unloadMinutes;
    a.cost += r.cost;
    a.fleetUtilWeighted += r.fleetUtilization * r.shipments;
  }
  return a;
}

const pct = (n: number, d: number) => (d > 0 ? (n / d) * 100 : 0);
const round1 = (n: number) => Math.round(n * 10) / 10;
const avgDelay = (a: Agg) => (a.delayed > 0 ? a.delayMinutes / a.delayed : 0);

function sentimentFor(change: number, better: "higher" | "lower" | "neutral", epsilon: number): TrendSentiment {
  if (better === "neutral" || Math.abs(change) < epsilon) return "neutral";
  return (change > 0) === (better === "higher") ? "positive" : "negative";
}

// ---------------------------------------------------------------- sections

function buildKpis(cur: Agg, prev: Agg, dockNow: number, dockPrev: number): AnalyticsKpi[] {
  const rel = (c: number, p: number) => (p > 0 ? round1(((c - p) / p) * 100) : 0);
  const onTime = pct(cur.onTime, cur.shipments);
  const onTimePrev = pct(prev.onTime, prev.shipments);
  const sla = pct(cur.slaMet, cur.shipments);
  const slaPrev = pct(prev.slaMet, prev.shipments);
  const dockChange = round1(dockNow - dockPrev);
  // Utilisation is good while it is productive and bad once the yard is saturated (85%+).
  const dockSentiment: TrendSentiment =
    Math.abs(dockChange) < 0.5 ? "neutral" : dockNow >= 85 ? (dockChange > 0 ? "negative" : "positive") : dockChange > 0 ? "positive" : "negative";

  return [
    { id: "shipments", label: "Total shipments", unit: "count", value: cur.shipments, previous: prev.shipments, change: rel(cur.shipments, prev.shipments), changeKind: "pct", sentiment: "neutral", description: "Shipments completed in the period. Volume change is shown but not judged good or bad." },
    { id: "on-time", label: "On-time delivery", unit: "percent", value: round1(onTime), previous: round1(onTimePrev), change: round1(onTime - onTimePrev), changeKind: "pts", sentiment: sentimentFor(onTime - onTimePrev, "higher", 0.1), description: "Share of shipments delivered within their planned window. Higher is better." },
    { id: "delayed", label: "Delayed shipments", unit: "count", value: cur.delayed, previous: prev.delayed, change: rel(cur.delayed, prev.delayed), changeKind: "pct", sentiment: sentimentFor(rel(cur.delayed, prev.delayed), "lower", 0.5), description: "Shipments delivered late. Fewer is better, so a decrease is a positive trend." },
    { id: "sla", label: "SLA compliance", unit: "percent", value: round1(sla), previous: round1(slaPrev), change: round1(sla - slaPrev), changeKind: "pts", sentiment: sentimentFor(sla - slaPrev, "higher", 0.1), description: "Shipments inside the contractual grace window, which tolerates some lateness. Higher is better." },
    { id: "avg-delay", label: "Avg delivery delay", unit: "minutes", value: Math.round(avgDelay(cur)), previous: Math.round(avgDelay(prev)), change: rel(avgDelay(cur), avgDelay(prev)), changeKind: "pct", sentiment: sentimentFor(rel(avgDelay(cur), avgDelay(prev)), "lower", 0.5), description: "Mean lateness of delayed shipments only. Shorter is better." },
    { id: "dock-utilization", label: "Avg dock utilization", unit: "percent", value: round1(dockNow), previous: round1(dockPrev), change: dockChange, changeKind: "pts", sentiment: dockSentiment, description: "Mean share of operable docks in use. Rising is positive until 85%, where congestion risk makes further increases negative." },
  ];
}

function buildTrend(records: DailyRecord[], range: number, bucketDays: number): TrendPoint[] {
  const start = LAST_DAY - range + 1;
  const points: TrendPoint[] = [];
  for (let from = start; from <= LAST_DAY; from += bucketDays) {
    const to = Math.min(LAST_DAY, from + bucketDays - 1);
    const a = aggregate(records.filter((r) => r.day >= from && r.day <= to));
    const first = shortDate(dayDate(from));
    const last = shortDate(dayDate(to));
    points.push({
      label: bucketDays > 1 ? last : first,
      rangeLabel: from === to ? first : `${first} – ${last}`,
      shipments: a.shipments,
      onTime: a.onTime,
      delayed: a.delayed,
      onTimePct: a.shipments > 0 ? round1(pct(a.onTime, a.shipments)) : null,
      avgCost: a.shipments > 0 ? Math.round(a.cost / a.shipments) : null,
    });
  }
  return points;
}

function buildPredictions(filters: AnalyticsFilters): PredictiveInsights {
  const shipments = riskShipments.filter(
    (s) => (!filters.facilityId || s.facilityId === filters.facilityId) && (!filters.carrier || s.carrier === filters.carrier),
  );
  const categoryCounts: Record<RiskCategory, number> = { low: 0, medium: 0, high: 0, critical: 0 };
  for (const s of shipments) categoryCounts[s.category]++;
  const histogram: DelayHistogramBin[] = Array.from({ length: 10 }, (_, i) => ({
    label: `${i * 10}–${i === 9 ? 100 : i * 10 + 9}%`,
    from: i * 10,
    to: i === 9 ? 100 : i * 10 + 9,
    count: 0,
    category: riskCategory(i * 10),
  }));
  for (const s of shipments) histogram[Math.min(9, Math.floor(s.probability / 10))].count++;
  return {
    asOf: MOCK_NOW,
    activeCount: shipments.length,
    atRiskCount: shipments.filter((s) => s.missesAppointment).length,
    categoryCounts,
    histogram,
    shipments,
    appointmentGraceMinutes: APPOINTMENT_GRACE_MINUTES,
  };
}

function rate(onTime: number, sla: number): PerformanceRating {
  if (onTime >= 95 && sla >= 97.5) return "excellent";
  if (onTime >= 93) return "good";
  if (onTime >= 90) return "watch";
  return "at-risk";
}

function buildCarriers(cur: DailyRecord[], prev: DailyRecord[]): CarrierPerformance[] {
  const names = [...new Set(cur.map((r) => r.carrier))];
  return names
    .map((carrier) => {
      const a = aggregate(cur.filter((r) => r.carrier === carrier));
      const p = aggregate(prev.filter((r) => r.carrier === carrier));
      const onTimePct = round1(pct(a.onTime, a.shipments));
      const slaPct = round1(pct(a.slaMet, a.shipments));
      return {
        carrier,
        shipments: a.shipments,
        onTimePct,
        avgDelayMinutes: Math.round(avgDelay(a)),
        slaPct,
        onTimeChangePts: p.shipments > 0 ? round1(onTimePct - pct(p.onTime, p.shipments)) : null,
        rating: rate(onTimePct, slaPct),
      };
    })
    .filter((c) => c.shipments > 0)
    .sort((a, b) => b.shipments - a.shipments);
}

function congestionOf(util: number, queueMinutes: number): CongestionLevel {
  if (util >= 85 || queueMinutes >= 45) return "high";
  if (util >= 75 || queueMinutes >= 35) return "elevated";
  return "normal";
}

function buildFacilities(cur: DailyRecord[], range: number, filters: AnalyticsFilters): FacilityIntelligence[] {
  const start = LAST_DAY - range + 1;
  return realFacilities
    .filter((f) => !filters.facilityId || f.id === filters.facilityId)
    .flatMap((f) => {
      const a = aggregate(cur.filter((r) => r.facilityId === f.id));
      if (a.shipments === 0) return [];
      const days = dockUtilization[f.id].slice(start, LAST_DAY + 1);
      const util = Math.round(days.reduce((n, v) => n + v, 0) / days.length);
      const queue = Math.round(a.queueMinutes / a.shipments);
      return [
        {
          facilityId: f.id,
          name: f.name,
          code: f.code,
          dockUtilizationPct: util,
          currentQueueSize: currentQueueSize(f.id),
          avgQueueMinutes: queue,
          avgUnloadMinutes: Math.round(a.unloadMinutes / a.shipments),
          delayedInbound: a.delayedInbound,
          inbound: a.inbound,
          congestion: congestionOf(util, queue),
        },
      ];
    });
}

function meanDock(ids: string[], from: number, to: number): number {
  const vals = ids.flatMap((id) => dockUtilization[id].slice(from, to + 1));
  return vals.length ? vals.reduce((n, v) => n + v, 0) / vals.length : 0;
}

function buildFleet(records: DailyRecord[], range: number, bucketDays: number, filters: AnalyticsFilters): FleetEfficiency {
  const vehicles = fleetVehicles().filter(
    (v) => (!filters.facilityId || v.facilityId === filters.facilityId) && (!filters.carrier || v.carrier === filters.carrier),
  );
  const count = (s: string) => vehicles.filter((v) => v.status === s).length;
  const assigned = vehicles.filter((v) => v.status === "assigned");
  const avgCap = assigned.length ? Math.round(assigned.reduce((n, v) => n + v.utilizationPct, 0) / assigned.length) : null;

  const start = LAST_DAY - range + 1;
  const raw: { label: string; rangeLabel: string; value: number | null }[] = [];
  for (let from = start; from <= LAST_DAY; from += bucketDays) {
    const to = Math.min(LAST_DAY, from + bucketDays - 1);
    const a = aggregate(records.filter((r) => r.day >= from && r.day <= to));
    const first = shortDate(dayDate(from));
    const last = shortDate(dayDate(to));
    raw.push({ label: bucketDays > 1 ? last : first, rangeLabel: from === to ? first : `${first} – ${last}`, value: a.shipments > 0 ? a.fleetUtilWeighted / a.shipments : null });
  }
  // Anchor the series to the current snapshot so the trend ends where the fleet cards say it is.
  const lastValue = [...raw].reverse().find((p) => p.value !== null)?.value ?? null;
  const offset = avgCap !== null && lastValue !== null ? avgCap - lastValue : 0;
  return {
    available: count("available"),
    assigned: assigned.length,
    maintenance: count("maintenance"),
    total: vehicles.length,
    avgCapacityUtilization: avgCap,
    trend: raw.map((p) => ({
      label: p.label,
      rangeLabel: p.rangeLabel,
      utilization: p.value === null ? null : Math.round(Math.min(100, Math.max(0, p.value + offset))),
    })),
  };
}

function breakdown(records: DailyRecord[], keyOf: (r: DailyRecord) => string, labelOf: (k: string) => string): CostBreakdownRow[] {
  const keys = [...new Set(records.map(keyOf))];
  return keys
    .map((key) => {
      const a = aggregate(records.filter((r) => keyOf(r) === key));
      return { key, label: labelOf(key), shipments: a.shipments, avgCost: a.shipments ? Math.round(a.cost / a.shipments) : 0 };
    })
    .filter((r) => r.shipments > 0)
    .sort((a, b) => b.avgCost - a.avgCost);
}

// ---------------------------------------------------------------- adapter

export const mockAnalyticsService: AnalyticsService = {
  async getAnalytics(filters) {
    const { range } = filters;
    const matches = (r: DailyRecord) =>
      (!filters.facilityId || r.facilityId === filters.facilityId) && (!filters.carrier || r.carrier === filters.carrier);
    const scoped = dailyRecords.filter(matches);
    const curStart = LAST_DAY - range + 1;
    const prevStart = curStart - range;
    const cur = scoped.filter((r) => r.day >= curStart);
    const prev = scoped.filter((r) => r.day >= prevStart && r.day < curStart);
    const curAgg = aggregate(cur);
    const prevAgg = aggregate(prev);

    // Dock utilisation belongs to a facility, not a carrier: average the facilities that appear in scope.
    const dockIds = realFacilities.filter((f) => cur.some((r) => r.facilityId === f.id)).map((f) => f.id);
    const bucketDays = range === 90 ? 6 : 1;
    const costOf = (a: Agg) => (a.shipments > 0 ? a.cost / a.shipments : null);
    const curCost = costOf(curAgg);
    const prevCost = costOf(prevAgg);
    const facilityName = (id: string) => realFacilities.find((f) => f.id === id)?.name ?? id;

    return {
      asOf: MOCK_NOW,
      filters,
      periodLabel: `${shortDate(dayDate(curStart))} – ${shortDate(dayDate(LAST_DAY))}`,
      previousPeriodLabel: `${shortDate(dayDate(prevStart))} – ${shortDate(dayDate(curStart - 1))}`,
      carriers: carrierNames,
      hasData: curAgg.shipments > 0,
      kpis: buildKpis(curAgg, prevAgg, meanDock(dockIds, curStart, LAST_DAY), meanDock(dockIds, prevStart, curStart - 1)),
      trend: buildTrend(scoped, range, bucketDays),
      bucketDays,
      predictions: buildPredictions(filters),
      carrierPerformance: buildCarriers(cur, prev),
      facilities: buildFacilities(cur, range, filters),
      fleet: buildFleet(scoped, range, bucketDays, filters),
      cost: {
        avgCostPerShipment: curCost === null ? null : Math.round(curCost),
        previousAvgCost: prevCost === null ? null : Math.round(prevCost),
        changePct: curCost !== null && prevCost ? round1(((curCost - prevCost) / prevCost) * 100) : null,
        byCarrier: breakdown(cur, (r) => r.carrier, (k) => k),
        byFacility: breakdown(cur, (r) => r.facilityId, facilityName),
      },
    } satisfies AnalyticsSnapshot;
  },
  async getCarriers() {
    return carrierNames;
  },
};

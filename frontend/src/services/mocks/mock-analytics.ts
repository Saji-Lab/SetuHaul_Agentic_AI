// Illustrative mock data for Phase 6 analytics. Nothing here is real or live.
//
// What is REUSED from existing mock data (not duplicated):
//   - facilities (IDs, names, codes)                       -> mock-data.ts
//   - carrier names                                        -> the shipment samples in mock-data.ts / mock-shipment-ops.ts
//   - active shipments, planned/current ETA, exceptions    -> mock-shipment-ops.ts
//   - dock utilisation anchor, queue sizes                 -> mock-facility-ops.ts overview
//   - fleet vehicles (status, carrier, capacity use)       -> mock-facility-ops.ts fleet snapshot
//   - shipment-to-facility links                           -> dock, queue and appointment records
//
// What is NEW (analytics-only): 180 days of per-facility, per-carrier daily history and the carrier/facility
// profiles that generate it, plus the toy risk heuristic. History is generated from a fixed hash, so every
// render and every build produces identical numbers. The "present" is MOCK_NOW, not the real clock.
import type { RiskCategory, RiskShipment } from "@/types/analytics";
import { diffMinutes, shiftTimestamp } from "@/lib/format";
import { facilities as allFacilities } from "./mock-data";
import { getAppointmentRequests, getDockSnapshot, getFacilityOverview, getFleetSchedulingSnapshot } from "./mock-facility-ops";
import { MOCK_NOW, shipmentSummaries } from "./mock-shipment-ops";

export const HISTORY_DAYS = 180;
/** Index of the most recent day in the history (the day of MOCK_NOW). */
export const LAST_DAY = HISTORY_DAYS - 1;
export const APPOINTMENT_GRACE_MINUTES = 30;

export const realFacilities = allFacilities.filter((f) => f.id !== "all");

/** Deterministic pseudo-random number in [0, 1) derived from a string key. */
export function noise(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  h ^= h >>> 15;
  h = Math.imul(h, 2246822519);
  h ^= h >>> 13;
  return ((h >>> 0) % 100000) / 100000;
}

// ---------------------------------------------------------------- profiles

interface CarrierProfile {
  name: string;
  /** Mean shipments per day across the network. */
  daily: number;
  onTime: number;
  /** Mean delay of a late shipment, minutes. */
  avgDelay: number;
  /** Illustrative base cost per shipment, USD. */
  cost: number;
  /** Change in on-time rate over the whole history (fraction). */
  drift: number;
  /** Share of this carrier's volume per facility; sums to 1. */
  share: Record<string, number>;
}

const carrierProfiles: CarrierProfile[] = [
  { name: "Northline Freight", daily: 30, onTime: 0.962, avgDelay: 58, cost: 1180, drift: 0.008, share: { "chi-01": 0.5, "atl-03": 0.3, "dal-02": 0.2 } },
  { name: "Meridian Logistics", daily: 26, onTime: 0.944, avgDelay: 74, cost: 1240, drift: -0.012, share: { "dal-02": 0.4, "atl-03": 0.35, "chi-01": 0.25 } },
  { name: "Pacific Haul Co.", daily: 24, onTime: 0.951, avgDelay: 66, cost: 1320, drift: 0.01, share: { "lax-04": 0.8, "dal-02": 0.2 } },
  { name: "Southbound Carriers", daily: 22, onTime: 0.935, avgDelay: 81, cost: 1050, drift: 0.004, share: { "atl-03": 0.7, "dal-02": 0.3 } },
  { name: "Gulf Coast Transport", daily: 20, onTime: 0.918, avgDelay: 92, cost: 1100, drift: -0.018, share: { "dal-02": 0.6, "atl-03": 0.25, "chi-01": 0.15 } },
  { name: "Cascade Freightways", daily: 14, onTime: 0.957, avgDelay: 55, cost: 1390, drift: 0.006, share: { "lax-04": 1 } },
  { name: "Summit Freight Lines", daily: 16, onTime: 0.93, avgDelay: 88, cost: 1450, drift: 0.002, share: { "lax-04": 0.55, "chi-01": 0.25, "dal-02": 0.2 } },
  { name: "Prairie Haulage", daily: 22, onTime: 0.946, avgDelay: 69, cost: 990, drift: 0.009, share: { "chi-01": 0.65, "dal-02": 0.35 } },
  { name: "Keystone Transport", daily: 18, onTime: 0.953, avgDelay: 63, cost: 1075, drift: -0.004, share: { "atl-03": 0.45, "chi-01": 0.55 } },
];

export const carrierNames: string[] = carrierProfiles.map((c) => c.name).sort();

interface FacilityProfile {
  /** Subtracted from the carrier on-time rate (fraction): busier yards run later. */
  congestionPenalty: number;
  /** Multiplier on carrier delay durations. */
  delayFactor: number;
  /** Multiplier on illustrative cost. */
  costFactor: number;
  queueMinutes: number;
  unloadMinutes: number;
  /** Share of volume that is inbound. */
  inboundShare: number;
}

const facilityProfiles: Record<string, FacilityProfile> = {
  "chi-01": { congestionPenalty: 0.012, delayFactor: 1.0, costFactor: 1.0, queueMinutes: 36, unloadMinutes: 52, inboundShare: 0.61 },
  "dal-02": { congestionPenalty: 0.0, delayFactor: 0.9, costFactor: 0.94, queueMinutes: 17, unloadMinutes: 44, inboundShare: 0.43 },
  "atl-03": { congestionPenalty: 0.022, delayFactor: 1.08, costFactor: 1.03, queueMinutes: 41, unloadMinutes: 57, inboundShare: 0.55 },
  "lax-04": { congestionPenalty: 0.03, delayFactor: 1.15, costFactor: 1.12, queueMinutes: 47, unloadMinutes: 63, inboundShare: 0.72 },
};

// ---------------------------------------------------------------- daily history

export interface DailyRecord {
  /** 0 = oldest day, LAST_DAY = day of MOCK_NOW. */
  day: number;
  facilityId: string;
  carrier: string;
  shipments: number;
  onTime: number;
  delayed: number;
  /** Sum of delay minutes over delayed shipments. */
  delayMinutes: number;
  /** Shipments within the SLA grace window (always >= onTime). */
  slaMet: number;
  inbound: number;
  delayedInbound: number;
  /** Per-shipment minute totals, so averages can be weighted by volume. */
  queueMinutes: number;
  unloadMinutes: number;
  cost: number;
  /** Mean capacity utilisation of this carrier's fleet that day, 0-100. */
  fleetUtilization: number;
}

/** Unbiased rounding: small daily counts would otherwise round the expected value toward zero. */
const stochastic = (x: number, key: string) => Math.floor(x + noise(key));
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** ISO date ("YYYY-MM-DD") for a history day index. */
export function dayDate(day: number): string {
  return shiftTimestamp(`${MOCK_NOW.slice(0, 10)}T00:00:00`, -(LAST_DAY - day) * 1440).slice(0, 10);
}

function weekdayFactor(day: number): number {
  const [y, m, d] = dayDate(day).split("-").map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return [0.52, 1.06, 1.08, 1.05, 1.04, 0.98, 0.64][dow];
}

function buildRecords(): DailyRecord[] {
  const out: DailyRecord[] = [];
  for (let day = 0; day < HISTORY_DAYS; day++) {
    const progress = day / LAST_DAY;
    const dow = weekdayFactor(day);
    for (const c of carrierProfiles) {
      for (const [facilityId, share] of Object.entries(c.share)) {
        const f = facilityProfiles[facilityId];
        const key = `${c.name}|${facilityId}|${day}`;
        const shipments = Math.max(0, Math.round(c.daily * share * dow * (1 + 0.08 * progress) * (0.88 + noise(`v${key}`) * 0.24)));
        // A mild disruption two weeks back gives the previous-period comparisons something to show.
        const dip = day >= LAST_DAY - 16 && day <= LAST_DAY - 10 ? 0.02 : 0;
        const pOnTime = clamp(c.onTime + 0.015 + c.drift * (progress - 0.5) - f.congestionPenalty - dip + (noise(`p${key}`) - 0.5) * 0.04, 0.8, 0.995);
        const delayed = clamp(stochastic(shipments * (1 - pOnTime), `d${key}`), 0, shipments);
        const onTime = shipments - delayed;
        const avgDelay = c.avgDelay * f.delayFactor * (0.85 + noise(`a${key}`) * 0.3);
        const graceShare = 0.35 + noise(`g${key}`) * 0.25;
        const inbound = stochastic(shipments * f.inboundShare, `n${key}`);
        out.push({
          day,
          facilityId,
          carrier: c.name,
          shipments,
          onTime,
          delayed,
          delayMinutes: Math.round(delayed * avgDelay),
          slaMet: onTime + stochastic(delayed * graceShare, `s${key}`),
          inbound,
          delayedInbound: Math.min(delayed, stochastic(delayed * f.inboundShare, `i${key}`)),
          queueMinutes: Math.round(shipments * f.queueMinutes * (0.8 + noise(`q${key}`) * 0.4)),
          unloadMinutes: Math.round(shipments * f.unloadMinutes * (0.9 + noise(`u${key}`) * 0.2)),
          cost: Math.round(shipments * c.cost * f.costFactor * (1 + 0.035 * progress) * (0.93 + noise(`c${key}`) * 0.14)),
          fleetUtilization: Math.round(clamp(66 + 6 * progress + (dow - 0.8) * 14 + (noise(`f${key}`) - 0.5) * 10, 40, 96)),
        });
      }
    }
  }
  return out;
}

export const dailyRecords: DailyRecord[] = buildRecords();

// ---------------------------------------------------------------- dock utilisation history

/** The existing facility overview supplies today's utilisation; history varies around it and ends on it. */
const currentUtilization: Record<string, number> = Object.fromEntries(
  getFacilityOverview(undefined).facilities.map((o) => [o.facility.id, o.utilizationPct]),
);

/** Daily dock utilisation per facility, 0-100. The last day equals the existing dock monitor figure. */
export const dockUtilization: Record<string, number[]> = Object.fromEntries(
  realFacilities.map((f) => {
    const anchor = currentUtilization[f.id] ?? 60;
    const raw = Array.from({ length: HISTORY_DAYS }, (_, day) =>
      clamp(anchor - 6 + (weekdayFactor(day) - 0.9) * 22 + (noise(`dock|${f.id}|${day}`) - 0.5) * 12, 25, 98),
    );
    const shift = anchor - raw[LAST_DAY];
    return [f.id, raw.map((v) => Math.round(clamp(v + shift, 0, 100)))];
  }),
);

export function facilityProfile(facilityId: string): FacilityProfile {
  return facilityProfiles[facilityId];
}

export function carrierOnTimeBaseline(carrier: string): number {
  return carrierProfiles.find((c) => c.name === carrier)?.onTime ?? 0.94;
}

// ---------------------------------------------------------------- fleet snapshot (reused)

export function fleetVehicles() {
  return getFleetSchedulingSnapshot(undefined).vehicles;
}

export function currentQueueSize(facilityId: string): number {
  return getFacilityOverview(undefined).facilities.find((o) => o.facility.id === facilityId)?.queueSize ?? 0;
}

// ---------------------------------------------------------------- simulated ETA risk

/** Destination state -> nearest facility, used only when a shipment has no dock, queue or appointment record. */
const stateToFacility: Record<string, string> = {
  IL: "chi-01", OH: "chi-01", IN: "chi-01", MI: "chi-01", MN: "chi-01", WI: "chi-01", MO: "chi-01", KY: "chi-01", NE: "chi-01",
  TX: "dal-02", OK: "dal-02", NM: "dal-02", LA: "dal-02", AR: "dal-02",
  GA: "atl-03", NC: "atl-03", FL: "atl-03", TN: "atl-03", VA: "atl-03", MD: "atl-03", PA: "atl-03", NJ: "atl-03", NY: "atl-03", MA: "atl-03",
  CA: "lax-04", AZ: "lax-04", NV: "lax-04", WA: "lax-04", OR: "lax-04", ID: "lax-04", UT: "lax-04", CO: "lax-04",
};

function facilityForShipment(): Map<string, string> {
  const map = new Map<string, string>();
  for (const d of getDockSnapshot(undefined).docks) if (d.assignment) map.set(d.assignment.shipmentId, d.facilityId);
  for (const q of getDockSnapshot(undefined).queue) map.set(q.shipmentId, q.facilityId);
  for (const a of getAppointmentRequests(undefined).requests) if (!map.has(a.shipmentId)) map.set(a.shipmentId, a.facilityId);
  for (const s of shipmentSummaries) {
    if (map.has(s.id)) continue;
    const state = s.destination.split(",")[1]?.trim() ?? "";
    map.set(s.id, stateToFacility[state] ?? "chi-01");
  }
  return map;
}

export const RISK_THRESHOLDS = { medium: 30, high: 50, critical: 70 } as const;

export function riskCategory(probability: number): RiskCategory {
  if (probability >= RISK_THRESHOLDS.critical) return "critical";
  if (probability >= RISK_THRESHOLDS.high) return "high";
  if (probability >= RISK_THRESHOLDS.medium) return "medium";
  return "low";
}

const severityWeight = { low: 0.04, medium: 0.1, high: 0.16 } as const;

/**
 * SIMULATED risk for every active shipment. A transparent toy heuristic over fields that already exist in the
 * mock data (ETA slip, status, open exception, carrier baseline, facility congestion). It is not a trained
 * model and carries no accuracy claim.
 */
function buildRiskShipments(): RiskShipment[] {
  const facilityOf = facilityForShipment();
  return shipmentSummaries
    .filter((s) => s.status !== "delivered")
    .map((s): RiskShipment => {
      const facilityId = facilityOf.get(s.id) ?? "chi-01";
      const slip = Math.max(0, diffMinutes(s.plannedEta, s.eta));
      const baseline = carrierOnTimeBaseline(s.carrier);
      const congestion = facilityProfiles[facilityId].congestionPenalty / 0.03;
      const p = clamp(
        0.06 +
          (Math.min(slip, 300) / 300) * 0.38 +
          (s.status === "delayed" ? 0.18 : 0) +
          (s.exception ? severityWeight[s.exception.severity] : 0) +
          (1 - baseline) +
          congestion * 0.08 +
          noise(`risk|${s.id}`) * 0.08,
        0.02,
        0.97,
      );
      const probability = Math.round(p * 100);
      const extra = Math.max(0, Math.round(((p - 0.2) * 140) / 5) * 5);
      const predictedDelay = slip + extra;
      const factors: string[] = [];
      if (slip > 0) factors.push(`Current ETA is already ${slip} min behind schedule`);
      if (s.status === "delayed") factors.push("Shipment is flagged as delayed");
      if (s.exception) factors.push(`Open exception: ${s.exception.summary}`);
      factors.push(`Carrier baseline on-time rate ${(baseline * 100).toFixed(1)}% (mock)`);
      if (congestion > 0.6) factors.push("Destination facility is congested (mock)");
      if (!s.exception && slip === 0 && factors.length === 1) factors.push("No delay signals; low baseline risk");
      return {
        shipmentId: s.id,
        carrier: s.carrier,
        facilityId,
        route: `${s.origin} → ${s.destination}`,
        probability,
        category: riskCategory(probability),
        scheduledEta: s.plannedEta,
        currentEta: s.eta,
        predictedEta: shiftTimestamp(s.eta, extra),
        predictedDelayMinutes: predictedDelay,
        currentSlipMinutes: slip,
        missesAppointment: predictedDelay > APPOINTMENT_GRACE_MINUTES,
        factors,
      };
    })
    .sort((a, b) => b.probability - a.probability || a.shipmentId.localeCompare(b.shipmentId));
}

export const riskShipments: RiskShipment[] = buildRiskShipments();

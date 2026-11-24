// UI-facing shapes for Phase 6 (Logistics Intelligence & Analytics).
// NOT a backend API contract. Every value behind these types is deterministic mock data;
// predictions are simulated by a toy heuristic and are not model output.

export type AnalyticsRange = 7 | 30 | 90;
export const ANALYTICS_RANGES: readonly AnalyticsRange[] = [7, 30, 90];
export const DEFAULT_ANALYTICS_RANGE: AnalyticsRange = 30;

export interface AnalyticsFilters {
  range: AnalyticsRange;
  /** Real facility ID; undefined means all facilities. */
  facilityId?: string;
  /** Carrier name as used by shipments; undefined means all carriers. */
  carrier?: string;
}

export type MetricUnit = "count" | "percent" | "minutes";
/** Whether a change is good, bad or not judged. */
export type TrendSentiment = "positive" | "negative" | "neutral";

export type AnalyticsKpiId = "shipments" | "on-time" | "delayed" | "sla" | "avg-delay" | "dock-utilization";

export interface AnalyticsKpi {
  id: AnalyticsKpiId;
  label: string;
  unit: MetricUnit;
  value: number;
  previous: number;
  /** Percentage points for `percent` metrics, relative percent for the others. */
  change: number;
  changeKind: "pts" | "pct";
  sentiment: TrendSentiment;
  /** What the metric means and how to read its trend. */
  description: string;
}

export interface TrendPoint {
  /** Short axis label, e.g. "Nov 17". */
  label: string;
  /** Range covered by the bucket, e.g. "Nov 12 – Nov 17"; equals `label` for single days. */
  rangeLabel: string;
  shipments: number;
  onTime: number;
  delayed: number;
  /** 0-100, null when the bucket has no shipments. */
  onTimePct: number | null;
  avgCost: number | null;
}

export type RiskCategory = "low" | "medium" | "high" | "critical";

export interface RiskShipment {
  shipmentId: string;
  carrier: string;
  facilityId: string;
  route: string;
  /** Delay probability, 0-100 (simulated). */
  probability: number;
  category: RiskCategory;
  scheduledEta: string;
  currentEta: string;
  predictedEta: string;
  /** Minutes the predicted ETA is after the scheduled ETA (negative = early). */
  predictedDelayMinutes: number;
  /** Minutes the current ETA already slips past the scheduled ETA. */
  currentSlipMinutes: number;
  missesAppointment: boolean;
  /** Plain-language inputs the mock heuristic used. */
  factors: string[];
}

export interface DelayHistogramBin {
  label: string;
  from: number;
  to: number;
  count: number;
  category: RiskCategory;
}

export interface PredictiveInsights {
  asOf: string;
  /** Active (not yet delivered) shipments in scope. */
  activeCount: number;
  atRiskCount: number;
  categoryCounts: Record<RiskCategory, number>;
  histogram: DelayHistogramBin[];
  /** Highest probability first. */
  shipments: RiskShipment[];
  /** Minutes of delay beyond schedule treated as "missing the appointment". */
  appointmentGraceMinutes: number;
}

export type PerformanceRating = "excellent" | "good" | "watch" | "at-risk";

export interface CarrierPerformance {
  carrier: string;
  shipments: number;
  onTimePct: number;
  /** Mean delay of late shipments, minutes. */
  avgDelayMinutes: number;
  slaPct: number;
  /** On-time change vs the previous period in percentage points, null with no prior data. */
  onTimeChangePts: number | null;
  rating: PerformanceRating;
}

export type CongestionLevel = "normal" | "elevated" | "high";

export interface FacilityIntelligence {
  facilityId: string;
  name: string;
  code: string;
  dockUtilizationPct: number;
  /** Current snapshot from the dock monitor, minutes; mirrors existing queue data. */
  currentQueueSize: number;
  avgQueueMinutes: number;
  avgUnloadMinutes: number;
  delayedInbound: number;
  inbound: number;
  congestion: CongestionLevel;
}

export interface FleetEfficiency {
  /** Snapshot counts from the existing fleet data (frozen mock time). */
  available: number;
  assigned: number;
  maintenance: number;
  total: number;
  /** Mean capacity utilisation across assigned vehicles, 0-100; null with none assigned. */
  avgCapacityUtilization: number | null;
  trend: { label: string; rangeLabel: string; utilization: number | null }[];
}

export interface CostBreakdownRow {
  key: string;
  label: string;
  shipments: number;
  avgCost: number;
}

export interface CostIntelligence {
  avgCostPerShipment: number | null;
  previousAvgCost: number | null;
  /** Relative change vs the previous period, percent. */
  changePct: number | null;
  byCarrier: CostBreakdownRow[];
  byFacility: CostBreakdownRow[];
}

export interface AnalyticsSnapshot {
  asOf: string;
  filters: AnalyticsFilters;
  /** Human-readable period, e.g. "Nov 17 – Nov 23". */
  periodLabel: string;
  previousPeriodLabel: string;
  /** All options the filter bar may offer. */
  carriers: string[];
  /** False when the filters match no shipment history at all. */
  hasData: boolean;
  kpis: AnalyticsKpi[];
  trend: TrendPoint[];
  /** Days per trend bucket (1 for 7 and 30 day ranges). */
  bucketDays: number;
  predictions: PredictiveInsights;
  carrierPerformance: CarrierPerformance[];
  facilities: FacilityIntelligence[];
  fleet: FleetEfficiency;
  cost: CostIntelligence;
}

export interface AnalyticsService {
  getAnalytics(filters: AnalyticsFilters): Promise<AnalyticsSnapshot>;
  /** Carrier names that can be offered in the carrier filter. */
  getCarriers(): Promise<string[]>;
}

// Domain types for the Operations Control Tower.
// These describe what the UI needs. They are NOT a backend API contract;
// a future FastAPI adapter is responsible for mapping its responses to them.

import type { ExceptionCategory } from "./driver";

export type ShipmentStatus = "in-transit" | "delivered" | "delayed" | "scheduled";

export type Severity = "low" | "medium" | "high";

export interface ShipmentException {
  severity: Severity;
  summary: string;
}

export interface Shipment {
  id: string;
  origin: string;
  destination: string;
  carrier: string;
  status: ShipmentStatus;
  /** Naive local timestamp, "YYYY-MM-DDTHH:mm:ss". */
  eta: string;
  exception: ShipmentException | null;
}

export type KpiTone = "teal" | "blue" | "amber" | "red";
export type KpiId = "active" | "on-time" | "delayed" | "exceptions";

export interface Kpi {
  id: KpiId;
  title: string;
  value: string;
  caption: string;
  trend: string;
  tone: KpiTone;
}

export interface StatusCount {
  status: ShipmentStatus;
  count: number;
}

export interface OperationalException {
  id: string;
  shipmentId: string;
  type: string;
  severity: Severity;
  /** Naive local timestamp, "YYYY-MM-DDTHH:mm:ss". */
  reportedAt: string;
}

export type ApprovalStatus = "awaiting-review" | "escalated" | "info-requested";

export interface ApprovalRequest {
  id: string;
  type: string;
  shipmentId: string;
  status: ApprovalStatus;
}

export interface ApprovalSummary {
  pendingCount: number;
  items: ApprovalRequest[];
}

export interface Facility {
  id: string;
  name: string;
  code: string;
  /** City/state, or a network-wide label for the aggregate "all" entry. */
  location: string;
}

export interface UserIdentity {
  name: string;
  role: string;
  email: string;
  initials: string;
}

/** Shipment as shown in list and inbound views. `eta` is the current estimate. */
export interface ShipmentSummary extends Shipment {
  /** Original scheduled arrival, "YYYY-MM-DDTHH:mm:ss". */
  plannedEta: string;
  /** Actual arrival; null until the shipment has arrived/been delivered. */
  actualEta: string | null;
}

export type MilestoneState = "completed" | "current" | "upcoming";

export interface ShipmentMilestone {
  id: string;
  label: string;
  state: MilestoneState;
  /** Occurred time for completed steps, expected time otherwise; null if unknown. */
  at: string | null;
  /** True when `at` is a forecast rather than something that happened. */
  estimated: boolean;
  note?: string;
}

export interface EtaRevision {
  recordedAt: string;
  eta: string;
  reason: string;
}

export interface ShipmentDetail extends ShipmentSummary {
  /** Plain-language description of what is happening to the shipment right now. */
  operationalStatus: string;
  milestones: ShipmentMilestone[];
  etaHistory: EtaRevision[];
  relatedExceptions: OperationalException[];
  relatedApprovals: ApprovalRequest[];
}

export type InboundStage = "expected" | "arrived" | "delayed" | "awaiting-unloading";

export interface InboundShipment {
  stage: InboundStage;
  shipment: ShipmentSummary;
  /** Gate check-in time, when the shipment has arrived on site. */
  arrivedAt: string | null;
  note: string;
}

export interface InboundSnapshot {
  /** The moment the snapshot describes, "YYYY-MM-DDTHH:mm:ss". */
  asOf: string;
  items: InboundShipment[];
}

export interface DashboardSnapshot {
  kpis: Kpi[];
  statusDistribution: StatusCount[];
  shipments: Shipment[];
  exceptions: OperationalException[];
  pendingExceptionCount: number;
  approvals: ApprovalSummary;
}

// ---------------------------------------------------------------------------
// Phase 3: facility operations, docks, fleet scheduling and appointments.
// UI-facing shapes only; NOT a FastAPI contract.
// ---------------------------------------------------------------------------

/** "all" (or undefined) means the network-wide aggregate. */
export type FacilityScope = string | undefined;

export type DockType = "inbound" | "outbound" | "cross-dock";
export type DockStatus = "available" | "occupied" | "reserved" | "maintenance";

export interface DockAssignment {
  shipmentId: string;
  vehicleId: string;
  carrier: string;
}

export interface Dock {
  id: string;
  facilityId: string;
  type: DockType;
  status: DockStatus;
  assignment: DockAssignment | null;
  /** Planned arrival for the assigned vehicle. */
  scheduledArrival: string | null;
  /** Gate/dock arrival; only for occupied docks. */
  actualArrival: string | null;
  /** Estimated unloading/loading completion; only for occupied docks. */
  estimatedCompletion: string | null;
  /** Minutes the vehicle arrived after its scheduled slot (0 if on time). */
  lateByMinutes: number;
  /** Minutes past estimated completion at snapshot time (0 if not overrunning). */
  overrunMinutes: number;
  note?: string;
}

export interface QueuedVehicle {
  id: string;
  facilityId: string;
  vehicleId: string;
  shipmentId: string;
  carrier: string;
  scheduledArrival: string;
  arrivedAt: string;
  /** Minutes waiting at snapshot time. */
  waitingMinutes: number;
  /** Dock type the vehicle needs. */
  needs: DockType;
}

export interface FacilityAlert {
  id: string;
  facilityId: string;
  severity: Severity;
  message: string;
}

export interface DockSnapshot {
  asOf: string;
  scope: FacilityScope;
  docks: Dock[];
  queue: QueuedVehicle[];
  /** Waits at or above this many minutes are flagged as delayed. */
  queueDelayThresholdMinutes: number;
}

export interface FacilityOverview {
  facility: Facility;
  inboundShipments: number;
  outboundShipments: number;
  totalDocks: number;
  availableDocks: number;
  occupiedDocks: number;
  reservedDocks: number;
  maintenanceDocks: number;
  /** Occupied / operable (non-maintenance) docks, 0-100. */
  utilizationPct: number;
  queueSize: number;
  longestWaitMinutes: number;
  alerts: FacilityAlert[];
  /** Short plain-language activity lines. */
  activity: string[];
}

export interface FacilityOverviewSnapshot {
  asOf: string;
  scope: FacilityScope;
  /** Always every real facility, so a selector/table can compare them. */
  facilities: FacilityOverview[];
  /** Totals across the facilities in scope. */
  aggregate: Omit<FacilityOverview, "facility" | "alerts" | "activity">;
  alerts: FacilityAlert[];
}

export type VehicleStatus = "available" | "assigned" | "maintenance";

export interface FleetVehicle {
  id: string;
  type: string;
  carrier: string;
  /** Facility the vehicle is based at / currently near. */
  facilityId: string;
  status: VehicleStatus;
  currentAssignment: { shipmentId: string; summary: string } | null;
  /** Payload capacity in tonnes. */
  capacityTonnes: number;
  /** Share of capacity in use, 0-100. */
  utilizationPct: number;
}

export interface SchedulingRecommendation {
  id: string;
  facilityId: string;
  vehicleId: string;
  shipmentId: string;
  /** Short action title, e.g. "Assign VH-204 to SH-48122". */
  title: string;
  rationale: string;
  impact: string;
  /** Rough minutes saved (positive) or cost (negative) the mock attaches to the proposal. */
  impactMinutes: number;
  priority: Severity;
}

export interface FleetSchedulingSnapshot {
  asOf: string;
  scope: FacilityScope;
  vehicles: FleetVehicle[];
  recommendations: SchedulingRecommendation[];
}

export type AppointmentStatus = "pending" | "approved" | "rejected";

export interface AppointmentSlot {
  /** "YYYY-MM-DD". */
  date: string;
  /** "HH:mm". */
  start: string;
  end: string;
}

export interface AppointmentRequest {
  id: string;
  shipmentId: string;
  facilityId: string;
  carrier: string;
  requestedSlot: AppointmentSlot;
  /** Set once approved; may differ from the requested slot. */
  confirmedSlot: AppointmentSlot | null;
  dockPreference: DockType | null;
  status: AppointmentStatus;
  /** When the request was submitted, "YYYY-MM-DDTHH:mm:ss". */
  submittedAt: string;
  note?: string;
}

export interface AppointmentSnapshot {
  asOf: string;
  scope: FacilityScope;
  requests: AppointmentRequest[];
}

// ---------------------------------------------------------------------------
// Phase 4: exception management and approval workflows.
// UI-facing shapes only; NOT a FastAPI contract. All AI content is simulated.
// The Phase 1 `OperationalException`, `ApprovalRequest` and `ApprovalStatus` types
// keep describing the dashboard summary; the richer Phase 4 shapes use distinct names.
// ---------------------------------------------------------------------------

export type ExceptionSeverity = "critical" | "high" | "medium" | "low";
export type ExceptionStatus = "open" | "investigating" | "awaiting-approval" | "resolved" | "closed";

export type ApprovalRisk = "low" | "medium" | "high";
export type ApprovalDecisionStatus = "pending" | "approved" | "rejected" | "executed";

export interface ExceptionRecord {
  id: string;
  type: string;
  severity: ExceptionSeverity;
  status: ExceptionStatus;
  shipmentId: string;
  facilityId: string;
  carrier: string;
  /** "YYYY-MM-DDTHH:mm:ss". */
  detectedAt: string;
  /** Null when nobody owns it yet. */
  owner: string | null;
  recommendedAction: string;
  /** The related approval request, if one was raised. */
  approvalId: string | null;
  /** Set on exceptions created from a driver report; seeded records leave it unset. */
  category?: ExceptionCategory;
  /** "driver" for records created from a driver report. Unset for seeded records. */
  source?: "driver";
}

export type InvestigationEventKind =
  | "detected"
  | "monitoring"
  | "investigation-started"
  | "evidence-collected"
  | "ai-analysis"
  | "recommendation"
  | "approval-requested";

export interface InvestigationEvent {
  id: string;
  kind: InvestigationEventKind;
  label: string;
  at: string;
  detail: string;
  /** True for steps produced by the simulated AI rather than a person or system. */
  simulated: boolean;
}

export interface ExceptionEvidence {
  observations: string[];
  shipmentEvents: { at: string; text: string }[];
  /** Minutes the current ETA is later than plan; 0 when on plan. */
  delayMinutes: number;
  /** Dock/yard context at the exception's facility; null when none is recorded. */
  facilityContext: string | null;
}

export interface ExceptionInvestigation {
  problemSummary: string;
  contributingFactors: string[];
  suggestedAction: string;
  /** Illustrative score, 0-100. Not a real model output. */
  confidencePct: number;
  supportingEvidence: string[];
}

export interface ExceptionDetail extends ExceptionRecord {
  shipment: ShipmentSummary;
  timeline: InvestigationEvent[];
  evidence: ExceptionEvidence;
  investigation: ExceptionInvestigation;
}

export interface ExceptionSnapshot {
  asOf: string;
  scope: FacilityScope;
  items: ExceptionRecord[];
}

export interface ApprovalRecord {
  id: string;
  requestType: string;
  shipmentId: string;
  exceptionId: string | null;
  facilityId: string;
  initiatedBy: string;
  requestedAction: string;
  risk: ApprovalRisk;
  /** "YYYY-MM-DDTHH:mm:ss". */
  requestedAt: string;
  status: ApprovalDecisionStatus;
  /** Set once a mock decision has been recorded. */
  decidedAt?: string;
  decisionReason?: string;
}

export interface ApprovalBusinessContext {
  whatHappened: string;
  whyActionRequired: string;
  operationalImpact: string;
  ifNoAction: string;
}

export interface AIRecommendation {
  action: string;
  rationale: string;
  supportingEvidence: string[];
  /** Illustrative score, 0-100. Not a real model output. */
  confidencePct: number;
  expectedImpact: string;
  risk: ApprovalRisk;
}

export interface ApprovalAlternative {
  id: string;
  title: string;
  description: string;
  benefit: string;
  downside: string;
  risk: ApprovalRisk;
}

export interface ApprovalDetail extends ApprovalRecord {
  shipment: ShipmentSummary;
  context: ApprovalBusinessContext;
  recommendation: AIRecommendation;
  alternatives: ApprovalAlternative[];
}

export interface ApprovalSnapshot {
  asOf: string;
  scope: FacilityScope;
  items: ApprovalRecord[];
}

// ---------------------------------------------------------------------------
// Phase 5: Agentic AI command center.
// UI-facing shapes only; NOT a FastAPI contract. Every agent, task, tool call, timeline
// event, recommendation and confidence score is simulated sample content. No agent runs.
// ---------------------------------------------------------------------------

export type AgentStatus = "active" | "idle" | "paused" | "error";
export type AgentTaskStatus = "queued" | "running" | "completed" | "failed" | "awaiting-approval" | "cancelled";
/** Same scale as exception severity so priorities line up with the exception they came from. */
export type AgentTaskPriority = ExceptionSeverity;

export interface AgentCapability {
  id: string;
  label: string;
  description: string;
}

export interface AgentPerformanceMetrics {
  /** Succeeded / (succeeded + failed), 0-100. Illustrative. */
  successRatePct: number;
  /** Average execution duration in seconds. Illustrative. */
  avgDurationSeconds: number;
  /** Illustrative throughput over the 24 hours before the snapshot. */
  tasksLast24h: number;
  failedLast24h: number;
}

export interface AgentRecord {
  id: string;
  name: string;
  description: string;
  purpose: string;
  capabilities: AgentCapability[];
  status: AgentStatus;
  /** Mock registration date, "YYYY-MM-DD". */
  createdAt: string;
  /** Last execution time, "YYYY-MM-DDTHH:mm:ss"; null if it has never run. */
  lastExecutionAt: string | null;
  /** Lifetime totals. Illustrative; larger than the sample task set below. */
  tasksProcessed: number;
  tasksSucceeded: number;
  tasksFailed: number;
  currentTaskId: string | null;
  /** Why the agent is in the error or paused state, when it is. */
  statusNote: string | null;
  metrics: AgentPerformanceMetrics;
}

/** An agent plus its task counts inside the selected facility scope. */
export interface AgentSnapshot {
  agent: AgentRecord;
  /** Tasks in scope, by status. */
  counts: Record<AgentTaskStatus, number>;
  currentTask: AgentTaskRecord | null;
}

export interface AgentTaskRecord {
  id: string;
  agentId: string;
  agentName: string;
  type: string;
  shipmentId: string;
  exceptionId: string | null;
  approvalId: string | null;
  facilityId: string;
  status: AgentTaskStatus;
  priority: AgentTaskPriority;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
  /** Minutes from start to completion; elapsed minutes at snapshot time while running; null if not started. */
  durationMinutes: number | null;
  resultSummary: string;
}

export interface AgentSummary {
  totalAgents: number;
  activeAgents: number;
  /** Running tasks in scope. */
  tasksInProgress: number;
  /** Queued tasks in scope. */
  pendingTasks: number;
  failedTasks: number;
  /** Tasks in scope whose linked Phase 4 approval is still pending. */
  recommendationsAwaitingApproval: number;
}

export interface AgentsOverview {
  asOf: string;
  scope: FacilityScope;
  agents: AgentSnapshot[];
  summary: AgentSummary;
}

export interface AgentDetail {
  asOf: string;
  scope: FacilityScope;
  agent: AgentRecord;
  /** Tasks in scope, newest first. */
  tasks: AgentTaskRecord[];
  /** All of this agent's sample tasks, ignoring the facility scope. */
  totalSampleTasks: number;
}

export interface AgentTaskFilters {
  facilityId?: string;
  agentId?: string;
  status?: AgentTaskStatus;
  priority?: AgentTaskPriority;
}

export interface AgentTaskSnapshot {
  asOf: string;
  scope: FacilityScope;
  items: AgentTaskRecord[];
}

export type AgentToolId =
  | "shipment-lookup"
  | "eta-retrieval"
  | "facility-capacity-lookup"
  | "dock-availability-lookup"
  | "fleet-availability-lookup"
  | "exception-creation"
  | "approval-request-creation";

export type AgentToolCallStatus = "succeeded" | "failed" | "running";

export interface AgentToolCall {
  id: string;
  tool: AgentToolId;
  /** Display name, e.g. "Shipment lookup". */
  toolName: string;
  purpose: string;
  inputSummary: string;
  outputSummary: string;
  status: AgentToolCallStatus;
  /** Illustrative duration in milliseconds; null while running. */
  durationMs: number | null;
}

export type AgentTaskEventKind =
  | "created"
  | "assigned"
  | "context-retrieved"
  | "investigation-started"
  | "tool-invoked"
  | "result-received"
  | "recommendation-generated"
  | "approval-requested"
  | "completed"
  | "failed"
  | "cancelled";

export interface AgentTaskEvent {
  id: string;
  kind: AgentTaskEventKind;
  label: string;
  detail: string;
  /** "YYYY-MM-DDTHH:mm:ss". Illustrative, not a runtime trace. */
  at: string;
  state: "done" | "in-progress" | "failed";
}

export interface AgentTaskResult {
  summary: string;
  findings: string[];
  recommendedAction: string | null;
  /** Illustrative score, 0-100. Not a real model output. Null when there is no recommendation. */
  confidencePct: number | null;
}

export interface AgentTaskDetail extends AgentTaskRecord {
  agent: AgentRecord;
  shipment: ShipmentSummary;
  /** Resolved from Phase 4; null when the task has no exception. */
  exception: ExceptionRecord | null;
  /** Resolved from Phase 4; null when the task has no approval. */
  approval: ApprovalRecord | null;
  events: AgentTaskEvent[];
  toolCalls: AgentToolCall[];
  result: AgentTaskResult;
}

export type AgentActivityKind =
  | "task-started"
  | "delay-detected"
  | "investigation-completed"
  | "recommendation-generated"
  | "approval-requested"
  | "task-failed"
  | "task-completed";

export interface AgentActivityEvent {
  id: string;
  kind: AgentActivityKind;
  agentId: string;
  agentName: string;
  facilityId: string;
  description: string;
  entity: { kind: "task" | "shipment" | "exception" | "approval"; id: string };
  at: string;
}

export interface AgentActivitySnapshot {
  asOf: string;
  scope: FacilityScope;
  items: AgentActivityEvent[];
}

/**
 * Single seam between the UI and its data source. The mock adapter implements
 * it today; a FastAPI-backed adapter can implement it later without any
 * component changes.
 */
export interface OperationsService {
  getDashboardSnapshot(): Promise<DashboardSnapshot>;
  getShipments(): Promise<ShipmentSummary[]>;
  /** Resolves to null when no shipment has the given ID. */
  getShipmentDetail(id: string): Promise<ShipmentDetail | null>;
  getInboundSnapshot(): Promise<InboundSnapshot>;
  getFacilities(): Promise<Facility[]>;
  /** Per-facility cards plus aggregate totals for the facilities in scope. */
  getFacilityOverview(facilityId?: string): Promise<FacilityOverviewSnapshot>;
  getDockSnapshot(facilityId?: string): Promise<DockSnapshot>;
  getFleetSchedulingSnapshot(facilityId?: string): Promise<FleetSchedulingSnapshot>;
  getAppointmentRequests(facilityId?: string): Promise<AppointmentSnapshot>;
  /** Exceptions; optionally limited to one facility. */
  getExceptions(facilityId?: string): Promise<ExceptionSnapshot>;
  /** Resolves to null when no exception has the given ID. */
  getExceptionDetail(id: string): Promise<ExceptionDetail | null>;
  /** Approval requests; optionally limited to one facility. */
  getApprovals(facilityId?: string): Promise<ApprovalSnapshot>;
  /** Resolves to null when no approval has the given ID. */
  getApprovalDetail(id: string): Promise<ApprovalDetail | null>;
  /** Agent registry with per-status task counts inside the facility scope. Agent definitions are network-wide. */
  getAgents(facilityId?: string): Promise<AgentsOverview>;
  /** Resolves to null when no agent has the given ID. */
  getAgentDetail(id: string, facilityId?: string): Promise<AgentDetail | null>;
  getAgentTasks(filters?: AgentTaskFilters): Promise<AgentTaskSnapshot>;
  /** Resolves to null when no task has the given ID. */
  getAgentTaskDetail(id: string): Promise<AgentTaskDetail | null>;
  getAgentActivity(facilityId?: string): Promise<AgentActivitySnapshot>;
  getCurrentUser(): Promise<UserIdentity>;
}

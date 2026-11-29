// Illustrative mock data for the Agentic AI command center (Phase 5).
// Nothing here is live: no agent runs, no model is called and no tool is executed. Every task,
// timeline event, tool call, finding, recommendation and confidence score is hand-written sample
// content. The "present" is fixed at MOCK_NOW.
//
// Relationships (kept consistent on purpose, and checked when this module loads):
//   Agent 1──* AgentTask           an agent's status, current task and last execution derive from its tasks
//   Task *──1 Shipment             IDs come from the existing shipment dataset (Phase 2)
//   Task *──0..1 ExceptionRecord   same shipment and facility as the Phase 4 exception
//   Task *──0..1 ApprovalRecord    the Phase 4 approval for that exception; no second approval workflow
//   Task status mirrors the approval: pending -> awaiting-approval, approved/executed -> completed,
//   rejected -> cancelled.
//   Facility scope filters tasks and activity; agent definitions stay network-wide.
import type {
  AgentActivityEvent,
  AgentActivityKind,
  AgentActivitySnapshot,
  AgentCapability,
  AgentDetail,
  AgentRecord,
  AgentSnapshot,
  AgentsOverview,
  AgentTaskDetail,
  AgentTaskEvent,
  AgentTaskFilters,
  AgentTaskPriority,
  AgentTaskRecord,
  AgentTaskSnapshot,
  AgentTaskStatus,
  AgentToolCall,
  AgentToolCallStatus,
  AgentToolId,
  AgentStatus,
  ExceptionRecord,
  FacilityScope,
  ShipmentSummary,
} from "@/types/operations";
import { diffMinutes, shiftTimestamp } from "@/lib/format";
import { facilities } from "./mock-data";
import { approvalRecords, exceptionRecords } from "./mock-exception-approval";
import { MOCK_NOW, findShipmentDetail } from "./mock-shipment-ops";

const realFacilityIds = facilities.filter((f) => f.id !== "all").map((f) => f.id);
const normaliseScope = (s: FacilityScope) => (s && realFacilityIds.includes(s) ? s : undefined);
const ts = (hhmm: string, day = "2026-11-23") => `${day}T${hhmm}:00`;
const at = (base: string, seconds: number) => shiftTimestamp(base, seconds / 60);

// ------------------------------------------------------------------ tools

export const agentTools: Record<AgentToolId, { name: string; purpose: string }> = {
  "shipment-lookup": { name: "Shipment lookup", purpose: "Read shipment status, route and carrier" },
  "eta-retrieval": { name: "ETA retrieval", purpose: "Read the current ETA and its revision history" },
  "facility-capacity-lookup": { name: "Facility capacity lookup", purpose: "Read facility dock utilisation and yard queue" },
  "dock-availability-lookup": { name: "Dock availability lookup", purpose: "Read free and reserved docks for a window" },
  "fleet-availability-lookup": { name: "Fleet availability lookup", purpose: "Read idle vehicles and carrier capacity" },
  "exception-creation": { name: "Exception creation", purpose: "Raise an operational exception record" },
  "approval-request-creation": { name: "Approval request creation", purpose: "Raise a human approval request" },
};

// ------------------------------------------------------------------ agents

const cap = (id: string, label: string, description: string): AgentCapability => ({ id, label, description });

interface AgentSeed {
  id: string;
  name: string;
  description: string;
  purpose: string;
  capabilities: AgentCapability[];
  status: AgentStatus;
  createdAt: string;
  statusNote: string | null;
  succeeded: number;
  failed: number;
  avgDurationSeconds: number;
  tasksLast24h: number;
  failedLast24h: number;
}

const agentSeeds: AgentSeed[] = [
  {
    id: "AGT-101",
    name: "Shipment Monitoring Agent",
    description: "Watches shipment milestones and carrier signals and flags anything that drifts from plan.",
    purpose: "Catch deviations early so that operations staff see them before they turn into delays.",
    capabilities: [
      cap("milestone-tracking", "Milestone tracking", "Compares reported milestones against the plan"),
      cap("route-deviation", "Route deviation detection", "Flags vehicles leaving the planned corridor"),
      cap("document-checks", "Document checks", "Spots missing or mismatched paperwork"),
    ],
    status: "active", createdAt: "2026-02-09", statusNote: null,
    succeeded: 1811, failed: 31, avgDurationSeconds: 42, tasksLast24h: 96, failedLast24h: 1,
  },
  {
    id: "AGT-102",
    name: "Delay Prediction Agent",
    description: "Estimates which in-flight shipments are likely to miss their ETA and by how much.",
    purpose: "Turn ETA drift and external signals into an early delay warning with a quantified risk.",
    capabilities: [
      cap("eta-risk", "ETA risk scoring", "Scores the chance a shipment misses its window"),
      cap("weather-traffic", "Weather and traffic signals", "Reads advisories along the planned route"),
      cap("exception-raising", "Exception raising", "Opens an exception when risk crosses a threshold"),
    ],
    status: "error", createdAt: "2026-02-09", statusNote: "Last run failed: the weather advisory feed timed out. Sample failure for illustration.",
    succeeded: 1175, failed: 61, avgDurationSeconds: 95, tasksLast24h: 58, failedLast24h: 4,
  },
  {
    id: "AGT-103",
    name: "Facility Optimization Agent",
    description: "Reviews dock utilisation and yard queues and suggests ways to rebalance a facility.",
    purpose: "Keep dock throughput high and yard waits short across the network.",
    capabilities: [
      cap("dock-utilisation", "Dock utilisation analysis", "Finds idle and overloaded docks"),
      cap("yard-queue", "Yard queue review", "Identifies vehicles waiting beyond the dwell flag"),
      cap("capacity-forecast", "Capacity forecasting", "Projects facility load for the next shift"),
    ],
    status: "idle", createdAt: "2026-03-16", statusNote: null,
    succeeded: 405, failed: 7, avgDurationSeconds: 210, tasksLast24h: 22, failedLast24h: 0,
  },
  {
    id: "AGT-104",
    name: "Fleet Optimization Agent",
    description: "Matches idle vehicles and carrier capacity to shipments that need cover.",
    purpose: "Reduce delay by finding the best available vehicle or carrier when a plan slips.",
    capabilities: [
      cap("vehicle-matching", "Vehicle matching", "Pairs idle vehicles with uncovered shipments"),
      cap("carrier-capacity", "Carrier capacity check", "Reads carrier hours and equipment availability"),
      cap("carrier-change", "Carrier change proposals", "Drafts a carrier change for human approval"),
    ],
    status: "active", createdAt: "2026-03-16", statusNote: null,
    succeeded: 668, failed: 30, avgDurationSeconds: 128, tasksLast24h: 41, failedLast24h: 2,
  },
  {
    id: "AGT-105",
    name: "Appointment Scheduling Agent",
    description: "Proposes and confirms dock appointment slots against facility capacity.",
    purpose: "Keep appointments feasible and move them early when a shipment's timing changes.",
    capabilities: [
      cap("slot-proposal", "Slot proposals", "Suggests a slot that fits dock capacity"),
      cap("appointment-confirm", "Appointment confirmation", "Confirms slots with the carrier"),
      cap("dock-reschedule", "Dock rescheduling", "Drafts slot swaps to clear a queue"),
    ],
    status: "paused", createdAt: "2026-04-20", statusNote: "Paused by an operator (sample state). Queued tasks wait until it is resumed.",
    succeeded: 936, failed: 17, avgDurationSeconds: 64, tasksLast24h: 37, failedLast24h: 0,
  },
  {
    id: "AGT-106",
    name: "Exception Resolution Agent",
    description: "Investigates open exceptions and recommends a resolution for a person to approve.",
    purpose: "Shorten the time from exception to decision while keeping a human in the approval loop.",
    capabilities: [
      cap("investigation", "Exception investigation", "Collects evidence and identifies contributing factors"),
      cap("recommendation", "Resolution recommendations", "Proposes a primary action and alternatives"),
      cap("approval-request", "Approval requests", "Raises the request into the Phase 4 approval workflow"),
    ],
    status: "active", createdAt: "2026-04-20", statusNote: null,
    succeeded: 548, failed: 39, avgDurationSeconds: 188, tasksLast24h: 29, failedLast24h: 1,
  },
];

// ------------------------------------------------------------------ tasks

const tc = (tool: AgentToolId, inputSummary: string, outputSummary: string, durationMs: number, status: AgentToolCallStatus = "succeeded") => ({
  tool, inputSummary, outputSummary, durationMs, status,
});

interface TaskSeed {
  id: string;
  agentId: string;
  type: string;
  shipmentId: string;
  exceptionId: string | null;
  approvalId: string | null;
  facilityId: string;
  status: AgentTaskStatus;
  priority: AgentTaskPriority;
  created: string;
  /** Null while queued. */
  start: string | null;
  /** When the agent's own work finished (the hand-off time for tasks awaiting approval). */
  end: string | null;
  /** When the task was closed after the agent finished, e.g. cancelled after a rejection. */
  closed?: string;
  summary: string;
  findings: string[];
  action: string | null;
  confidencePct: number | null;
  tools: ReturnType<typeof tc>[];
}

const taskSeeds: TaskSeed[] = [
  // --- Weather delay on SH-48207 (Chicago): detection, then recommendation, then human approval AP-1204.
  {
    id: "TK-5001", agentId: "AGT-102", type: "ETA risk detection", shipmentId: "SH-48207", exceptionId: "EX-3088", approvalId: null,
    facilityId: "chi-01", status: "completed", priority: "high", created: ts("09:36"), start: ts("09:36"), end: ts("09:41"),
    summary: "Flagged a high risk that SH-48207 misses its 13:15 cross-dock slot and raised EX-3088.",
    findings: ["ETA revised about four hours later since booking", "Weather advisory covers the planned highway segment", "Average speed reported by the carrier has dropped"],
    action: "Raise an exception and hand over to the Exception Resolution Agent", confidencePct: 83,
    tools: [
      tc("shipment-lookup", "SH-48207", "In transit, Chicago-bound", 310),
      tc("eta-retrieval", "SH-48207 ETA history", "Two revisions, latest +4h vs plan", 280),
      tc("exception-creation", "Weather delay, severity high", "Exception EX-3088 created", 420),
    ],
  },
  {
    id: "TK-5002", agentId: "AGT-106", type: "Reroute recommendation", shipmentId: "SH-48207", exceptionId: "EX-3088", approvalId: "AP-1204",
    facilityId: "chi-01", status: "awaiting-approval", priority: "high", created: ts("09:41"), start: ts("09:42"), end: ts("09:52"),
    summary: "Recommended rerouting around the affected highway segment and raised approval AP-1204.",
    findings: ["Alternate route avoids the advisory area at the cost of extra distance", "Cross-dock slot CHI-D07 can be moved to 14:30 with no conflict", "Doing nothing leaves the shipment about four hours late"],
    action: "Approve the reroute and re-time the CHI-D07 slot", confidencePct: 78,
    tools: [
      tc("shipment-lookup", "SH-48207", "Route, carrier and current position", 295),
      tc("dock-availability-lookup", "CHI-01 cross-dock, 13:00-16:00", "CHI-D07 movable; no conflicts after 14:30", 540),
      tc("approval-request-creation", "Reroute request for EX-3088", "Approval AP-1204 created (pending)", 460),
    ],
  },
  // --- Mountain pass risk on SH-48090 (Los Angeles): detection, recommendation, fleet check in progress.
  {
    id: "TK-5003", agentId: "AGT-102", type: "ETA risk detection", shipmentId: "SH-48090", exceptionId: "EX-3094", approvalId: null,
    facilityId: "lax-04", status: "completed", priority: "critical", created: ts("10:15"), start: ts("10:15"), end: ts("10:20"),
    summary: "Detected that chain restrictions put the 16:00 LAX-D03 slot at risk and raised EX-3094.",
    findings: ["Vehicle is holding at a restriction checkpoint", "Remaining driver hours leave little room to wait", "Dock slot has no buffer"],
    action: "Raise a critical exception", confidencePct: 86,
    tools: [
      tc("shipment-lookup", "SH-48090", "In transit, holding at checkpoint", 330),
      tc("eta-retrieval", "SH-48090 ETA history", "ETA slipping; latest estimate after the slot", 300),
      tc("exception-creation", "Mountain pass closure risk, severity critical", "Exception EX-3094 created", 400),
    ],
  },
  {
    id: "TK-5004", agentId: "AGT-106", type: "Reroute recommendation", shipmentId: "SH-48090", exceptionId: "EX-3094", approvalId: "AP-1206",
    facilityId: "lax-04", status: "awaiting-approval", priority: "critical", created: ts("10:20"), start: ts("10:21"), end: ts("10:33"),
    summary: "Recommended the southern corridor and a re-timed LAX-D03 slot; approval AP-1206 is pending.",
    findings: ["Southern corridor is open and adds a manageable detour", "LAX-D03 can move to 18:00 without displacing another carrier", "High risk because the route change is hard to reverse"],
    action: "Approve the southern-corridor reroute and move LAX-D03 to 18:00", confidencePct: 81,
    tools: [
      tc("shipment-lookup", "SH-48090", "Position, route and driver hours", 310),
      tc("facility-capacity-lookup", "LAX-04 docks and yard queue", "Utilisation moderate; LAX-D03 reserved 16:00", 610),
      tc("dock-availability-lookup", "LAX-04 inbound, 16:00-20:00", "LAX-D03 free from 18:00", 520),
      tc("approval-request-creation", "Reroute request for EX-3094", "Approval AP-1206 created (pending)", 470),
    ],
  },
  {
    id: "TK-5005", agentId: "AGT-104", type: "Alternate vehicle availability check", shipmentId: "SH-48090", exceptionId: "EX-3094", approvalId: null,
    facilityId: "lax-04", status: "running", priority: "high", created: ts("11:47"), start: ts("11:48"), end: null,
    summary: "In progress: checking whether a relief vehicle could cover SH-48090 if the reroute is rejected.",
    findings: ["Looking for idle vehicles within range of the checkpoint"],
    action: null, confidencePct: null,
    tools: [
      tc("shipment-lookup", "SH-48090", "Carrier, equipment type and payload", 305),
      tc("fleet-availability-lookup", "LAX-04 idle vehicles, reefer-capable not required", "", 0, "running"),
    ],
  },
  // --- Yard queue on SH-48126 (Chicago): facility review, then dock reschedule proposal -> AP-1205.
  {
    id: "TK-5021", agentId: "AGT-103", type: "Yard queue review", shipmentId: "SH-48126", exceptionId: "EX-3090", approvalId: null,
    facilityId: "chi-01", status: "completed", priority: "high", created: ts("11:00"), start: ts("11:00"), end: ts("11:06"),
    summary: "Confirmed a growing inbound queue at CHI-01 and identified a lower-priority appointment that can move.",
    findings: ["All inbound docks are occupied and earlier unloads are overrunning", "Queue wait has passed the 45 minute flag", "One lower-priority appointment can slip without missing its window"],
    action: "Hand over to the Appointment Scheduling Agent", confidencePct: 76,
    tools: [
      tc("facility-capacity-lookup", "CHI-01 docks and yard queue", "Inbound docks full; one vehicle waiting 65 min", 590),
      tc("dock-availability-lookup", "CHI-01 inbound, 11:00-14:00", "No free inbound dock before 13:30", 530),
    ],
  },
  {
    id: "TK-5006", agentId: "AGT-105", type: "Dock reschedule proposal", shipmentId: "SH-48126", exceptionId: "EX-3090", approvalId: "AP-1205",
    facilityId: "chi-01", status: "awaiting-approval", priority: "high", created: ts("11:06"), start: ts("11:06"), end: ts("11:15"),
    summary: "Proposed swapping a lower-priority slot so SH-48126 can unload sooner; approval AP-1205 is pending.",
    findings: ["Swap leaves the other carrier inside its appointment window", "Smallest change that clears the queue"],
    action: "Approve the slot swap to move SH-48126 to the next free inbound dock", confidencePct: 74,
    tools: [
      tc("dock-availability-lookup", "CHI-01 inbound, 11:30-14:00", "Next free inbound dock at 12:30", 510),
      tc("approval-request-creation", "Dock reschedule for EX-3090", "Approval AP-1205 created (pending)", 450),
    ],
  },
  // --- Driver hours on SH-48184 (Chicago).
  {
    id: "TK-5007", agentId: "AGT-104", type: "Carrier change matching", shipmentId: "SH-48184", exceptionId: "EX-3085", approvalId: "AP-1201",
    facilityId: "chi-01", status: "awaiting-approval", priority: "medium", created: ts("08:56"), start: ts("08:56"), end: ts("09:07"),
    summary: "Matched idle vehicle VH-1051 to SH-48184 and raised carrier change approval AP-1201.",
    findings: ["Assigned driver is close to the hours-of-service limit", "VH-1051 is idle at CHI-01 with matching dry-van capacity", "Switching avoids roughly 150 minutes of further delay"],
    action: "Approve the carrier change to VH-1051", confidencePct: 72,
    tools: [
      tc("shipment-lookup", "SH-48184", "Dry van, driver hours nearly exhausted", 300),
      tc("fleet-availability-lookup", "CHI-01 idle vehicles, 53' dry van", "VH-1051 available", 480),
      tc("approval-request-creation", "Carrier change for EX-3085", "Approval AP-1201 created (pending)", 440),
    ],
  },
  // --- Temperature excursion on SH-48148 (Los Angeles).
  {
    id: "TK-5008", agentId: "AGT-106", type: "Detention charge recommendation", shipmentId: "SH-48148", exceptionId: "EX-3091", approvalId: "AP-1198",
    facilityId: "lax-04", status: "awaiting-approval", priority: "high", created: ts("10:12"), start: ts("10:13"), end: ts("10:26"),
    summary: "Recommended accepting a detention charge so the reefer can be inspected on arrival; approval AP-1198 is pending.",
    findings: ["Reefer reading above its set range for a limited window", "Vehicle is queued for an inbound dock, extending time on site", "Inspection needs a dock door and a qualified inspector"],
    action: "Approve the detention charge and prioritise an inspection dock", confidencePct: 84,
    tools: [
      tc("shipment-lookup", "SH-48148", "Reefer load, in the yard queue", 320),
      tc("facility-capacity-lookup", "LAX-04 yard queue", "Vehicle queued; inbound docks occupied", 600),
      tc("approval-request-creation", "Detention charge for EX-3091", "Approval AP-1198 created (pending)", 465),
    ],
  },
  // --- Routine monitoring work.
  {
    id: "TK-5009", agentId: "AGT-101", type: "Paperwork discrepancy flag", shipmentId: "SH-48137", exceptionId: "EX-3086", approvalId: null,
    facilityId: "atl-03", status: "completed", priority: "medium", created: ts("11:32"), start: ts("11:32"), end: ts("11:34"),
    summary: "Flagged a bill of lading quantity that does not match the advance ship notice.",
    findings: ["Single line item differs between the two documents", "Vehicle is on dock ATL-D02 while the discrepancy is open"],
    action: "Notify the dock supervisor", confidencePct: 88,
    tools: [
      tc("shipment-lookup", "SH-48137", "On dock ATL-D02, paperwork attached", 290),
      tc("exception-creation", "Gate paperwork discrepancy, severity medium", "Exception EX-3086 created", 410),
    ],
  },
  {
    id: "TK-5010", agentId: "AGT-101", type: "Route deviation detection", shipmentId: "SH-48169", exceptionId: "EX-3089", approvalId: "AP-1200",
    facilityId: "atl-03", status: "completed", priority: "low", created: ts("08:08"), start: ts("08:08"), end: ts("08:12"),
    summary: "Detected a minor route deviation on SH-48169; the related reroute approval AP-1200 was approved.",
    findings: ["Vehicle left the planned corridor for a short stretch", "Arrival impact is small"],
    action: "Accept the revised route", confidencePct: 80,
    tools: [
      tc("shipment-lookup", "SH-48169", "In transit, off planned corridor", 300),
      tc("eta-retrieval", "SH-48169 ETA history", "ETA moved by under 30 minutes", 270),
      tc("approval-request-creation", "Reroute request for EX-3089", "Approval AP-1200 created", 430),
    ],
  },
  {
    id: "TK-5011", agentId: "AGT-101", type: "Missing proof-of-delivery check", shipmentId: "SH-48133", exceptionId: "EX-3079", approvalId: null,
    facilityId: "atl-03", status: "completed", priority: "medium", created: ts("07:28"), start: ts("07:28"), end: ts("07:32"),
    summary: "Found no proof of delivery on file for SH-48133 and linked it to EX-3079.",
    findings: ["Delivery milestone reported but no signed document attached", "Carrier contact is reachable"],
    action: "Request the document from the carrier", confidencePct: 85,
    tools: [
      tc("shipment-lookup", "SH-48133", "Delivered, no proof of delivery attached", 285),
      tc("exception-creation", "Missing proof of delivery, severity medium", "Exception EX-3079 created", 395),
    ],
  },
  {
    id: "TK-5012", agentId: "AGT-102", type: "ETA risk detection", shipmentId: "SH-48155", exceptionId: null, approvalId: null,
    facilityId: "dal-02", status: "failed", priority: "medium", created: ts("11:40"), start: ts("11:40"), end: ts("11:44"),
    summary: "Failed: the weather advisory feed timed out before a risk score could be produced.",
    findings: ["Shipment and ETA data were retrieved", "The weather advisory request timed out after three attempts"],
    action: null, confidencePct: null,
    tools: [
      tc("shipment-lookup", "SH-48155", "In transit toward Dallas", 305),
      tc("eta-retrieval", "SH-48155 ETA history", "No revisions recorded", 265),
      tc("eta-retrieval", "SH-48155 ETA with route weather advisories", "Timed out after 30,000 ms", 30000, "failed"),
    ],
  },
  {
    id: "TK-5013", agentId: "AGT-103", type: "Dock utilisation review", shipmentId: "SH-48112", exceptionId: null, approvalId: null,
    facilityId: "dal-02", status: "completed", priority: "low", created: ts("10:30"), start: ts("10:30"), end: ts("10:41"),
    summary: "Found three idle docks at DAL-02 and suggested no change; utilisation is low.",
    findings: ["Three docks idle with no queue", "No appointment conflicts this afternoon"],
    action: "No action required", confidencePct: 91,
    tools: [
      tc("facility-capacity-lookup", "DAL-02 docks and yard queue", "Utilisation below 50%, no queue", 575),
      tc("dock-availability-lookup", "DAL-02 inbound, 10:30-18:00", "Docks free across the window", 505),
    ],
  },
  {
    id: "TK-5014", agentId: "AGT-105", type: "Appointment slot proposal", shipmentId: "SH-48098", exceptionId: null, approvalId: null,
    facilityId: "dal-02", status: "queued", priority: "medium", created: ts("11:52"), start: null, end: null,
    summary: "Waiting: the Appointment Scheduling Agent is paused, so this task has not started.",
    findings: [],
    action: null, confidencePct: null,
    tools: [],
  },
  {
    id: "TK-5015", agentId: "AGT-105", type: "Appointment confirmation", shipmentId: "SH-48112", exceptionId: null, approvalId: null,
    facilityId: "dal-02", status: "completed", priority: "low", created: ts("06:50"), start: ts("06:50"), end: ts("06:55"),
    summary: "Confirmed a slot one hour later than requested to fit DAL-02 dock capacity.",
    findings: ["Requested 11:00 slot was fully booked", "12:00 slot fits capacity and the carrier window"],
    action: "Confirm the 12:00 slot", confidencePct: 90,
    tools: [
      tc("dock-availability-lookup", "DAL-02 inbound, 11:00-13:00", "12:00 slot open", 520),
      tc("shipment-lookup", "SH-48112", "Carrier window allows a one hour shift", 295),
    ],
  },
  {
    id: "TK-5016", agentId: "AGT-106", type: "Dock reschedule resolution", shipmentId: "SH-48172", exceptionId: "EX-3069", approvalId: "AP-1192",
    facilityId: "atl-03", status: "completed", priority: "medium", created: ts("06:12"), start: ts("06:12"), end: ts("06:25"),
    summary: "Recommended a dock reschedule for the outbound queue delay; approval AP-1192 was approved and executed.",
    findings: ["Outbound dock queue was building behind one slow load", "A reschedule cleared the backlog"],
    action: "Reschedule the outbound slot", confidencePct: 82,
    tools: [
      tc("facility-capacity-lookup", "ATL-03 outbound docks", "One dock overrunning, three waiting", 585),
      tc("approval-request-creation", "Dock reschedule for EX-3069", "Approval AP-1192 created", 445),
    ],
  },
  {
    id: "TK-5017", agentId: "AGT-106", type: "Carrier change recommendation", shipmentId: "SH-48213", exceptionId: "EX-3066", approvalId: "AP-1182",
    facilityId: "chi-01", status: "cancelled", priority: "low", created: ts("06:48", "2026-11-22"), start: ts("06:48", "2026-11-22"),
    end: ts("07:05", "2026-11-22"), closed: ts("08:10", "2026-11-22"),
    summary: "Cancelled after the reviewer rejected approval AP-1182; no carrier change was made.",
    findings: ["Late departure from the yard was recoverable without a carrier change", "Reviewer judged the change not worth the cost"],
    action: "Change carrier", confidencePct: 61,
    tools: [
      tc("shipment-lookup", "SH-48213", "Departed late, since recovered", 300),
      tc("fleet-availability-lookup", "CHI-01 idle vehicles", "Two candidates found", 495),
      tc("approval-request-creation", "Carrier change for EX-3066", "Approval AP-1182 created", 455),
    ],
  },
  {
    id: "TK-5018", agentId: "AGT-104", type: "Fleet availability sync", shipmentId: "SH-48141", exceptionId: "EX-3084", approvalId: null,
    facilityId: "chi-01", status: "failed", priority: "low", created: ts("11:21"), start: ts("11:21"), end: ts("11:25"),
    summary: "Failed: the fleet availability lookup returned an error, so no vehicle match was produced.",
    findings: ["Shipment details were retrieved", "The fleet availability service returned an error (sample failure)"],
    action: null, confidencePct: null,
    tools: [
      tc("shipment-lookup", "SH-48141", "Waiting on a dock assignment", 290),
      tc("fleet-availability-lookup", "CHI-01 idle vehicles", "Error: service unavailable (sample)", 8200, "failed"),
    ],
  },
  {
    id: "TK-5019", agentId: "AGT-101", type: "Inbound milestone check", shipmentId: "SH-48158", exceptionId: null, approvalId: null,
    facilityId: "chi-01", status: "running", priority: "low", created: ts("11:55"), start: ts("11:56"), end: null,
    summary: "In progress: comparing SH-48158 milestones against the plan before arrival at CHI-01.",
    findings: ["Milestones retrieved; comparison in progress"],
    action: null, confidencePct: null,
    tools: [
      tc("shipment-lookup", "SH-48158", "In transit, due 10:45 plan", 300),
      tc("eta-retrieval", "SH-48158 ETA history", "", 0, "running"),
    ],
  },
  {
    id: "TK-5020", agentId: "AGT-106", type: "Delay mitigation analysis", shipmentId: "SH-48151", exceptionId: "EX-3092", approvalId: null,
    facilityId: "lax-04", status: "running", priority: "low", created: ts("11:50"), start: ts("11:51"), end: null,
    summary: "In progress: investigating why no dock door has been assigned to SH-48151.",
    findings: ["Collecting dock and queue context for LAX-04"],
    action: null, confidencePct: null,
    tools: [
      tc("shipment-lookup", "SH-48151", "In transit, no dock door assigned", 300),
      tc("dock-availability-lookup", "LAX-04 inbound, 12:00-15:00", "", 0, "running"),
    ],
  },
];

// ------------------------------------------------------------------ integrity checks

function assertValid() {
  const exById = new Map(exceptionRecords.map((e) => [e.id, e]));
  const apById = new Map(approvalRecords.map((a) => [a.id, a]));
  const agentIds = new Set(agentSeeds.map((a) => a.id));
  const seen = new Set<string>();
  const fail = (t: TaskSeed, why: string): never => {
    throw new Error(`mock-agent-operations: ${t.id} ${why}`);
  };
  for (const t of taskSeeds) {
    if (seen.has(t.id)) fail(t, "has a duplicate ID");
    seen.add(t.id);
    if (!agentIds.has(t.agentId)) fail(t, `references unknown agent ${t.agentId}`);
    if (!realFacilityIds.includes(t.facilityId)) fail(t, `references unknown facility ${t.facilityId}`);
    if (!findShipmentDetail(t.shipmentId)) fail(t, `references unknown shipment ${t.shipmentId}`);
    const ex = t.exceptionId ? exById.get(t.exceptionId) : null;
    if (t.exceptionId) {
      if (!ex) fail(t, `references unknown exception ${t.exceptionId}`);
      else if (ex.shipmentId !== t.shipmentId || ex.facilityId !== t.facilityId) fail(t, "disagrees with its exception on shipment or facility");
    }
    if (t.approvalId) {
      const ap = apById.get(t.approvalId);
      if (!ap) fail(t, `references unknown approval ${t.approvalId}`);
      else {
        if (ap.exceptionId !== t.exceptionId) fail(t, "approval belongs to a different exception");
        const expected: AgentTaskStatus =
          ap.status === "pending" ? "awaiting-approval" : ap.status === "rejected" ? "cancelled" : "completed";
        if (t.status !== expected) fail(t, `is ${t.status} but its approval is ${ap.status}`);
      }
    } else if (t.status === "awaiting-approval") fail(t, "awaits approval without an approval");
    if (t.status === "queued" && t.start) fail(t, "is queued but has a start time");
    if (t.status === "running" && (!t.start || t.end)) fail(t, "is running with inconsistent times");
    if (t.status !== "queued" && t.status !== "running" && (!t.start || !t.end)) fail(t, "is finished without start or end");
    const lastTool = t.tools[t.tools.length - 1];
    if (t.status === "running" && lastTool?.status !== "running") fail(t, "is running without an in-flight tool call");
    if (t.status === "failed" && lastTool?.status !== "failed") fail(t, "failed without a failed tool call");
  }
  for (const a of agentSeeds) {
    const running = taskSeeds.some((t) => t.agentId === a.id && t.status === "running");
    if (running && a.status !== "active") throw new Error(`mock-agent-operations: ${a.id} has a running task but is ${a.status}`);
    if (!running && a.status === "active") throw new Error(`mock-agent-operations: ${a.id} is active with no running task`);
  }
}
assertValid();

// ------------------------------------------------------------------ derived records

const agentNameById = new Map(agentSeeds.map((a) => [a.id, a.name]));
const toMinutes = (a: string, b: string) => diffMinutes(a, b);

function toTaskRecord(t: TaskSeed): AgentTaskRecord {
  const completedAt = t.status === "cancelled" ? (t.closed ?? t.end) : t.status === "completed" || t.status === "failed" ? t.end : null;
  const durationMinutes = t.start ? toMinutes(t.start, t.end ?? MOCK_NOW) : null;
  return {
    id: t.id,
    agentId: t.agentId,
    agentName: agentNameById.get(t.agentId) ?? t.agentId,
    type: t.type,
    shipmentId: t.shipmentId,
    exceptionId: t.exceptionId,
    approvalId: t.approvalId,
    facilityId: t.facilityId,
    status: t.status,
    priority: t.priority,
    createdAt: t.created,
    startedAt: t.start,
    completedAt,
    durationMinutes,
    resultSummary: t.summary,
  };
}

const newestFirst = (a: AgentTaskRecord, b: AgentTaskRecord) =>
  b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id);

export const agentTaskRecords: AgentTaskRecord[] = taskSeeds.map(toTaskRecord).sort(newestFirst);

function latestActivity(agentId: string): string | null {
  const times = taskSeeds
    .filter((t) => t.agentId === agentId && t.start)
    .map((t) => (t.status === "running" ? MOCK_NOW : (t.closed ?? t.end ?? t.start!)));
  return times.length ? times.sort().at(-1)! : null;
}

export const agentRecords: AgentRecord[] = agentSeeds.map((a) => {
  const processed = a.succeeded + a.failed;
  return {
    id: a.id,
    name: a.name,
    description: a.description,
    purpose: a.purpose,
    capabilities: a.capabilities,
    status: a.status,
    createdAt: a.createdAt,
    lastExecutionAt: latestActivity(a.id),
    tasksProcessed: processed,
    tasksSucceeded: a.succeeded,
    tasksFailed: a.failed,
    currentTaskId: taskSeeds.find((t) => t.agentId === a.id && t.status === "running")?.id ?? null,
    statusNote: a.statusNote,
    metrics: {
      successRatePct: Math.round((a.succeeded / processed) * 1000) / 10,
      avgDurationSeconds: a.avgDurationSeconds,
      tasksLast24h: a.tasksLast24h,
      failedLast24h: a.failedLast24h,
    },
  };
});

const inScope = (facilityId: FacilityScope) => (r: { facilityId: string }) => !facilityId || r.facilityId === facilityId;

// ------------------------------------------------------------------ timeline and tool calls

function buildToolCalls(t: TaskSeed): AgentToolCall[] {
  return t.tools.map((c, i) => ({
    id: `${t.id}-T${i + 1}`,
    tool: c.tool,
    toolName: agentTools[c.tool].name,
    purpose: agentTools[c.tool].purpose,
    inputSummary: c.inputSummary,
    outputSummary: c.status === "running" ? "Waiting for a response (illustrative)" : c.outputSummary,
    status: c.status,
    durationMs: c.status === "running" ? null : c.durationMs,
  }));
}

function buildEvents(t: TaskSeed): AgentTaskEvent[] {
  const events: AgentTaskEvent[] = [];
  const push = (kind: AgentTaskEvent["kind"], label: string, detail: string, when: string, state: AgentTaskEvent["state"] = "done") =>
    events.push({ id: `${t.id}-E${events.length + 1}`, kind, label, detail, at: when, state });
  const agentName = agentNameById.get(t.agentId) ?? t.agentId;

  push("created", "Task created", `Illustrative record: ${t.type} for ${t.shipmentId}.`, t.created);
  push("assigned", "Agent assigned", `Assigned to ${agentName}.`, at(t.created, 15));
  if (!t.start) return events; // queued

  const durSec = Math.max(60, Math.round(toMinutes(t.start, t.end ?? MOCK_NOW) * 60));
  const slot = (frac: number) => at(t.start!, Math.round(durSec * frac));
  push("context-retrieved", "Context retrieved", `Loaded shipment ${t.shipmentId}${t.exceptionId ? ` and exception ${t.exceptionId}` : ""} (sample).`, t.start);
  push("investigation-started", "Investigation started", t.type + " began (simulated).", slot(0.1));

  const n = t.tools.length;
  t.tools.forEach((c, i) => {
    const name = agentTools[c.tool].name;
    const callAt = slot(0.2 + (0.55 * i) / Math.max(1, n));
    push("tool-invoked", `Tool invoked: ${name}`, c.inputSummary, callAt, c.status === "running" ? "in-progress" : "done");
    if (c.status === "running") return;
    const resultAt = at(callAt, Math.max(1, Math.round(c.durationMs / 1000)));
    push("result-received", c.status === "failed" ? `Result: ${name} failed` : `Result received: ${name}`, c.outputSummary, resultAt, c.status === "failed" ? "failed" : "done");
  });

  if (t.status === "running") return events;
  if (t.status === "failed") {
    push("failed", "Task failed", t.summary, t.end!, "failed");
    return events;
  }
  if (t.action) push("recommendation-generated", "Recommendation generated", t.action, at(t.end!, -10));
  if (t.approvalId) {
    const waiting = t.status === "awaiting-approval";
    push("approval-requested", "Human approval requested", `Approval ${t.approvalId} raised in the existing approval workflow.`, t.end!, waiting ? "in-progress" : "done");
  }
  if (t.status === "completed") push("completed", "Task completed", t.summary, t.end!);
  if (t.status === "cancelled") push("cancelled", "Task cancelled", t.summary, t.closed ?? t.end!, "failed");
  return events;
}

// ------------------------------------------------------------------ activity feed

function activityFor(t: TaskSeed): AgentActivityEvent[] {
  const out: AgentActivityEvent[] = [];
  const agentName = agentNameById.get(t.agentId) ?? t.agentId;
  const add = (kind: AgentActivityKind, description: string, when: string, entity: AgentActivityEvent["entity"]) =>
    out.push({ id: `ACT-${t.id}-${kind}`, kind, agentId: t.agentId, agentName, facilityId: t.facilityId, description, entity, at: when });

  if (t.start) add("task-started", `Started "${t.type}" on ${t.shipmentId}`, t.start, { kind: "task", id: t.id });
  if (t.status === "failed") add("task-failed", `Task failed: ${t.type} on ${t.shipmentId}`, t.end!, { kind: "task", id: t.id });
  if (t.status === "completed") {
    if (t.type === "ETA risk detection") add("delay-detected", `Delay risk detected on ${t.shipmentId}${t.exceptionId ? ` (${t.exceptionId})` : ""}`, t.end!, { kind: "shipment", id: t.shipmentId });
    else if (t.agentId === "AGT-101" || t.agentId === "AGT-103") add("investigation-completed", `Investigation completed: ${t.type} on ${t.shipmentId}`, t.end!, { kind: "task", id: t.id });
    else add("task-completed", `Task completed: ${t.type} on ${t.shipmentId}`, t.end!, { kind: "task", id: t.id });
  }
  if ((t.status === "awaiting-approval" || t.status === "cancelled" || (t.status === "completed" && t.approvalId)) && t.action) {
    add("recommendation-generated", `Recommendation generated for ${t.exceptionId ?? t.shipmentId}: ${t.action}`, at(t.end!, -10), { kind: t.exceptionId ? "exception" : "shipment", id: t.exceptionId ?? t.shipmentId });
  }
  if (t.approvalId) add("approval-requested", `Approval ${t.approvalId} requested for ${t.exceptionId}`, t.end!, { kind: "approval", id: t.approvalId });
  if (t.status === "cancelled") add("task-completed", `Task cancelled after ${t.approvalId} was rejected`, t.closed ?? t.end!, { kind: "task", id: t.id });
  return out;
}

const allActivity: AgentActivityEvent[] = taskSeeds
  .flatMap(activityFor)
  .sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id));

// ------------------------------------------------------------------ service functions

const zeroCounts = (): Record<AgentTaskStatus, number> => ({
  queued: 0, running: 0, completed: 0, failed: 0, "awaiting-approval": 0, cancelled: 0,
});

export function getAgents(facilityId: FacilityScope): AgentsOverview {
  const scope = normaliseScope(facilityId);
  const tasks = agentTaskRecords.filter(inScope(scope));
  const pending = new Set(approvalRecords.filter((a) => a.status === "pending").map((a) => a.id));
  const agents: AgentSnapshot[] = agentRecords.map((agent) => {
    const counts = zeroCounts();
    for (const t of tasks) if (t.agentId === agent.id) counts[t.status] += 1;
    return { agent, counts, currentTask: agentTaskRecords.find((t) => t.id === agent.currentTaskId) ?? null };
  });
  const count = (s: AgentTaskStatus) => tasks.filter((t) => t.status === s).length;
  return {
    asOf: MOCK_NOW,
    scope: scope ?? "all",
    agents,
    summary: {
      totalAgents: agentRecords.length,
      activeAgents: agentRecords.filter((a) => a.status === "active").length,
      tasksInProgress: count("running"),
      pendingTasks: count("queued"),
      failedTasks: count("failed"),
      recommendationsAwaitingApproval: tasks.filter((t) => t.status === "awaiting-approval" && t.approvalId && pending.has(t.approvalId)).length,
    },
  };
}

export function getAgentDetail(id: string, facilityId: FacilityScope): AgentDetail | null {
  const agent = agentRecords.find((a) => a.id === id);
  if (!agent) return null;
  const scope = normaliseScope(facilityId);
  const own = agentTaskRecords.filter((t) => t.agentId === id);
  return { asOf: MOCK_NOW, scope: scope ?? "all", agent, tasks: own.filter(inScope(scope)), totalSampleTasks: own.length };
}

export function getAgentTasks(filters: AgentTaskFilters = {}): AgentTaskSnapshot {
  const scope = normaliseScope(filters.facilityId);
  const items = agentTaskRecords.filter(
    (t) =>
      inScope(scope)(t) &&
      (!filters.agentId || t.agentId === filters.agentId) &&
      (!filters.status || t.status === filters.status) &&
      (!filters.priority || t.priority === filters.priority),
  );
  return { asOf: MOCK_NOW, scope: scope ?? "all", items };
}

export function getAgentTaskDetail(id: string): AgentTaskDetail | null {
  const seed = taskSeeds.find((t) => t.id === id);
  if (!seed) return null;
  const record = agentTaskRecords.find((t) => t.id === id)!;
  const agent = agentRecords.find((a) => a.id === seed.agentId)!;
  const shipment = findShipmentDetail(seed.shipmentId)!;
  return {
    ...record,
    agent,
    shipment,
    exception: exceptionRecords.find((e) => e.id === seed.exceptionId) ?? null,
    approval: approvalRecords.find((a) => a.id === seed.approvalId) ?? null,
    events: buildEvents(seed),
    toolCalls: buildToolCalls(seed),
    result: { summary: seed.summary, findings: seed.findings, recommendedAction: seed.action, confidencePct: seed.confidencePct },
  };
}

export function getAgentActivity(facilityId: FacilityScope): AgentActivitySnapshot {
  const scope = normaliseScope(facilityId);
  return { asOf: MOCK_NOW, scope: scope ?? "all", items: allActivity.filter(inScope(scope)) };
}

// ------------------------------------------------------------------ generated (runtime) tasks

/**
 * Detail view for an agent task created at runtime. No agent runs, so the task has no tool calls and
 * only the lifecycle events its record supports. `null` when the task's agent is not in the registry.
 */
export function buildGeneratedTaskDetail(
  task: AgentTaskRecord,
  exception: ExceptionRecord | null,
  shipment: ShipmentSummary,
): AgentTaskDetail | null {
  const agent = agentRecords.find((a) => a.id === task.agentId);
  if (!agent) return null;
  const events: AgentTaskEvent[] = [];
  const push = (kind: AgentTaskEvent["kind"], label: string, detail: string, when: string, state: AgentTaskEvent["state"] = "done") =>
    events.push({ id: `${task.id}-E${events.length + 1}`, kind, label, detail, at: when, state });
  push("created", "Task created", `Created from a driver exception report on ${task.shipmentId} (simulated).`, task.createdAt);
  push("assigned", "Agent assigned", `Assigned to ${task.agentName}.`, at(task.createdAt, 15));
  if (task.startedAt) push("investigation-started", "Investigation started", `${task.type} began (simulated).`, task.startedAt, task.status === "running" ? "in-progress" : "done");
  if (task.status === "completed" && task.completedAt) push("completed", "Task completed", task.resultSummary, task.completedAt);
  if (task.status === "failed" && task.completedAt) push("failed", "Task failed", task.resultSummary, task.completedAt, "failed");
  if (task.status === "cancelled" && task.completedAt) push("cancelled", "Task cancelled", task.resultSummary, task.completedAt, "failed");

  return {
    ...task,
    agent,
    shipment,
    exception,
    approval: null,
    events,
    toolCalls: [],
    result: {
      summary: task.resultSummary,
      findings: exception ? [`${exception.type} on ${task.shipmentId}, ${exception.status}.`, "Waiting for the agent to pick the task up (simulated)."] : [],
      recommendedAction: null,
      confidencePct: null,
    },
  };
}

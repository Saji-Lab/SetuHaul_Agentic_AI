// Illustrative mock data for exception management and approval workflows (Phase 4).
// Nothing here is live and nothing reflects a real backend or a real AI model. The
// "present" is fixed at MOCK_NOW, and every recommendation, confidence score and
// analysis below is hand-written sample content.
//
// Relationships (kept consistent on purpose):
//   Shipment 1──* ExceptionRecord      shipment IDs come from the existing sample shipment set
//   Facility 1──* ExceptionRecord, ApprovalRecord
//   ExceptionRecord 1──0..1 ApprovalRecord   via approvalId / exceptionId (same shipment and facility)
//   Exception status "awaiting-approval" always has a Pending approval.
//   Dock/yard context is looked up from the Phase 3 dock snapshot and only shown when the
//   shipment is at the exception's own facility.
//   Shipment-to-facility association is illustrative (see mock-facility-ops.ts).
import type {
  AIRecommendation,
  ApprovalAlternative,
  ApprovalBusinessContext,
  ApprovalDecisionStatus,
  ApprovalDetail,
  ApprovalRecord,
  ApprovalRisk,
  ApprovalSnapshot,
  ExceptionDetail,
  ExceptionRecord,
  ExceptionSeverity,
  ExceptionSnapshot,
  ExceptionStatus,
  FacilityScope,
  InvestigationEvent,
  ShipmentSummary,
} from "@/types/operations";
import { EXCEPTION_CATEGORY_LABELS, type DriverExceptionRecord } from "@/types/driver";
import { diffMinutes, shiftTimestamp } from "@/lib/format";
import { facilities } from "./mock-data";
import { getDockSnapshot } from "./mock-facility-ops";
import { MOCK_NOW, findShipmentDetail, shipmentSummaries } from "./mock-shipment-ops";

const realFacilityIds = facilities.filter((f) => f.id !== "all").map((f) => f.id);
const ts = (hhmm: string, day = "2026-11-23") => `${day}T${hhmm}:00`;
const normaliseScope = (s: FacilityScope) => (s && realFacilityIds.includes(s) ? s : "all");

// ------------------------------------------------------------------ exceptions

interface ExceptionSeed {
  id: string;
  shipmentId: string;
  facilityId: string;
  type: string;
  severity: ExceptionSeverity;
  status: ExceptionStatus;
  detectedAt: string;
  owner: string | null;
  approvalId: string | null;
  recommendedAction: string;
  summary: string;
  factors: string[];
  observations: string[];
  evidence: string[];
  confidencePct: number;
  /** Scales the timeline offsets for exceptions detected close to the snapshot time. */
  pace?: number;
}

const exceptionSeeds: ExceptionSeed[] = [
  {
    id: "EX-3094", shipmentId: "SH-48090", facilityId: "lax-04", type: "Mountain pass closure risk", severity: "critical",
    status: "awaiting-approval", detectedAt: ts("10:20"), owner: "Priya Raman", approvalId: "AP-1206",
    recommendedAction: "Reroute via the southern corridor and re-time the LAX-D03 slot",
    summary: "Chain restrictions on the mountain pass may close the planned route, putting the 16:00 dock slot at risk.",
    factors: ["Road restrictions reported on the planned corridor", "Driver has limited remaining drive time", "Dock slot LAX-D03 is reserved for 16:00 with no buffer"],
    observations: ["Carrier telemetry shows the vehicle holding at a restriction checkpoint.", "Sample road advisory lists the pass as restricted for the next several hours."],
    evidence: ["Checkpoint hold reported by carrier feed (sample)", "Dock LAX-D03 reservation at 16:00"],
    confidencePct: 81,
  },
  {
    id: "EX-3091", shipmentId: "SH-48148", facilityId: "lax-04", type: "Temperature excursion", severity: "high",
    status: "awaiting-approval", detectedAt: ts("10:12"), owner: "Marcus Webb", approvalId: "AP-1198",
    recommendedAction: "Approve the detention charge so the reefer unit can be inspected on arrival",
    summary: "The reefer unit logged a temperature reading above its set range, and the load is waiting in the yard queue for inspection.",
    factors: ["Reefer set-point drift reported by the unit sensor", "Vehicle is queued for an inbound dock, extending time on site", "Inspection requires a dock door and a qualified inspector"],
    observations: ["Sensor trace shows readings above range for a limited window (sample data).", "Vehicle is routed to the inbound yard queue on arrival."],
    evidence: ["Reefer sensor trace (sample)", "Yard queue entry Q-LAX-1"],
    confidencePct: 84,
  },
  {
    id: "EX-3088", shipmentId: "SH-48207", facilityId: "chi-01", type: "Weather delay", severity: "high",
    status: "awaiting-approval", detectedAt: ts("09:41"), owner: "Elena Ortiz", approvalId: "AP-1204",
    recommendedAction: "Approve a reroute that avoids the affected highway segment",
    summary: "Severe weather on the planned highway is slowing traffic and has pushed the ETA several hours later.",
    factors: ["Weather advisory on the primary route", "Reduced average speed reported by carrier", "Cross-dock slot CHI-D07 at 13:15 is unlikely to be met"],
    observations: ["ETA has been revised later by about four hours since booking.", "Alternate route adds distance but avoids the advisory area."],
    evidence: ["ETA history shows two revisions", "Cross-dock reservation CHI-D07 at 13:15"],
    confidencePct: 78,
  },
  {
    id: "EX-3090", shipmentId: "SH-48126", facilityId: "chi-01", type: "Yard queue wait escalating", severity: "high",
    status: "awaiting-approval", detectedAt: ts("11:00"), owner: "Dev Patel", approvalId: "AP-1205",
    recommendedAction: "Move the vehicle to the next free inbound dock by rescheduling a lower-priority appointment",
    summary: "The vehicle has been waiting in the yard queue for over an hour while inbound docks stay occupied.",
    factors: ["All inbound docks occupied", "Earlier arrivals are running over their estimated completion", "No cross-dock capacity free"],
    observations: ["Vehicle joined the yard queue at 10:55 and is still waiting.", "Wait passed the facility's 45 minute flag."],
    evidence: ["Yard queue entry Q-CHI-1 above the 45 minute threshold", "Inbound dock occupancy at the facility"],
    confidencePct: 74,
  },
  {
    id: "EX-3085", shipmentId: "SH-48184", facilityId: "chi-01", type: "Driver hours-of-service limit", severity: "medium",
    status: "awaiting-approval", detectedAt: ts("08:55"), owner: "Marcus Webb", approvalId: "AP-1201",
    recommendedAction: "Approve a carrier change to a driver with available hours",
    summary: "The assigned driver is close to the hours-of-service limit and cannot complete the run without relief.",
    factors: ["Driver hours nearly exhausted", "No relief driver confirmed by the carrier", "Idle vehicle with matching capacity is available at the facility"],
    observations: ["Carrier reports relief driver is still unconfirmed.", "ETA already revised about two and a half hours later."],
    evidence: ["Carrier hours report (sample)", "Fleet recommendation for VH-1051"],
    confidencePct: 72,
  },
  {
    id: "EX-3086", shipmentId: "SH-48137", facilityId: "atl-03", type: "Gate paperwork discrepancy", severity: "medium",
    status: "awaiting-approval", detectedAt: ts("11:33"), pace: 0.25, owner: "Elena Ortiz", approvalId: "AP-1203",
    recommendedAction: "Allow unloading to start with a documented paperwork exception",
    summary: "The bill of lading quantity does not match the advance ship notice, holding the vehicle at the dock.",
    factors: ["Quantity mismatch on paperwork", "Carrier contact not yet reachable", "Dock occupied while the discrepancy is open"],
    observations: ["Vehicle checked in at 11:32 and is on dock ATL-D02.", "Mismatch is a single line item (sample)."],
    evidence: ["Gate check-in note: paperwork under review", "Dock ATL-D02 occupancy"],
    confidencePct: 69,
  },
  {
    id: "EX-3074", shipmentId: "SH-48198", facilityId: "lax-04", type: "Dock appointment change", severity: "low",
    status: "awaiting-approval", detectedAt: ts("21:05", "2026-11-22"), owner: "Dev Patel", approvalId: "AP-1195",
    recommendedAction: "Approve moving the dock appointment to the next free slot",
    summary: "The shipment is running slightly late, so its original dock appointment will be missed.",
    factors: ["ETA slipped a little over half an hour", "Neighbouring appointments leave a free slot afterwards"],
    observations: ["The vehicle already occupies an outbound dock at the facility.", "Slip is small and stable."],
    evidence: ["ETA history shows a single revision", "Free slot after the current booking"],
    confidencePct: 88,
  },
  {
    id: "EX-3079", shipmentId: "SH-48133", facilityId: "atl-03", type: "Missing proof of delivery", severity: "medium",
    status: "investigating", detectedAt: ts("07:30"), owner: "Elena Ortiz", approvalId: "AP-1202",
    recommendedAction: "Accept a signed delivery photo as a one-time proof-of-delivery substitute",
    summary: "The shipment is marked delivered but no signed proof of delivery has been received from the carrier.",
    factors: ["Carrier has not uploaded the signed document", "Consignee confirmed receipt verbally (sample)"],
    observations: ["Delivery scan exists; the POD document is missing.", "Two reminders sent to the carrier, no reply yet."],
    evidence: ["Delivery scan recorded", "Reminder log (sample)"],
    confidencePct: 76,
  },
  {
    id: "EX-3089", shipmentId: "SH-48169", facilityId: "atl-03", type: "Route deviation", severity: "low",
    status: "investigating", detectedAt: ts("08:10"), owner: "Dev Patel", approvalId: "AP-1200",
    recommendedAction: "Accept the carrier's alternative route and update the planned path",
    summary: "The vehicle left the planned route and the carrier says it is avoiding a lane closure.",
    factors: ["Reported lane closure on the planned route", "Deviation adds only a small distance"],
    observations: ["ETA moved by about fifteen minutes.", "Vehicle is currently in the facility's inbound queue."],
    evidence: ["Position trace shows detour (sample)", "Yard queue entry Q-ATL-2"],
    confidencePct: 83,
  },
  {
    id: "EX-3093", shipmentId: "SH-48129", facilityId: "chi-01", type: "Origin yard congestion", severity: "medium",
    status: "investigating", detectedAt: ts("08:40"), owner: "Marcus Webb", approvalId: "AP-1199",
    recommendedAction: "Keep the reserved dock and move departure earlier by sequencing loading",
    summary: "The shipment is held at the origin yard and departure has slipped by about two and a half hours.",
    factors: ["Congestion at the origin yard", "Loading sequence not prioritised"],
    observations: ["Dock CHI-D03 is reserved for 15:30.", "ETA is still inside the reserved window."],
    evidence: ["Departure slip recorded", "Dock CHI-D03 reservation"],
    confidencePct: 71,
  },
  {
    id: "EX-3092", shipmentId: "SH-48151", facilityId: "lax-04", type: "Dock door not assigned", severity: "low",
    status: "open", detectedAt: ts("09:50"), owner: null, approvalId: null,
    recommendedAction: "Assign an unloading crew to dock LAX-D01",
    summary: "The vehicle is docked but no unloading crew has been assigned.",
    factors: ["Crew roster not updated for this shift"],
    observations: ["Vehicle has been on dock since 09:44.", "No crew assignment recorded."],
    evidence: ["Dock LAX-D01 occupancy", "Inbound note: unloading crew not yet assigned"],
    confidencePct: 80,
  },
  {
    id: "EX-3084", shipmentId: "SH-48141", facilityId: "chi-01", type: "Delayed dock assignment", severity: "low",
    status: "open", detectedAt: ts("11:20"), owner: null, approvalId: null,
    recommendedAction: "Assign the next available inbound dock",
    summary: "The vehicle checked in at the gate and is waiting for a dock assignment.",
    factors: ["Inbound docks busy", "Dock plan not yet refreshed"],
    observations: ["Joined the yard queue at 11:20.", "An inbound dock is expected to free up around 12:30 (sample)."],
    evidence: ["Yard queue entry Q-CHI-2", "Inbound dock estimated completions"],
    confidencePct: 77,
  },
  {
    id: "EX-3072", shipmentId: "SH-48101", facilityId: "atl-03", type: "Seal number mismatch", severity: "low",
    status: "resolved", detectedAt: ts("05:40"), owner: "Elena Ortiz", approvalId: "AP-1189",
    recommendedAction: "Document the mismatch and release the load",
    summary: "The seal number on the trailer did not match the paperwork; it was verified and cleared.",
    factors: ["Typographical error on paperwork"],
    observations: ["Seal inspected and photographed.", "Carrier confirmed corrected paperwork."],
    evidence: ["Inspection photo (sample)", "Corrected paperwork"],
    confidencePct: 92,
  },
  {
    id: "EX-3069", shipmentId: "SH-48172", facilityId: "atl-03", type: "Outbound dock queue delay", severity: "medium",
    status: "resolved", detectedAt: ts("06:15"), owner: "Dev Patel", approvalId: "AP-1192",
    recommendedAction: "Re-route the vehicle to the cross-dock once it frees up",
    summary: "The vehicle waited for an outbound dock while all outbound docks were occupied.",
    factors: ["Outbound docks fully occupied", "Cross-dock idle for part of the morning"],
    observations: ["Vehicle moved to the cross-dock.", "Delay ended below the facility flag."],
    evidence: ["Dock reassignment (sample)", "Delivered ahead of the revised plan"],
    confidencePct: 86,
  },
  {
    id: "EX-3066", shipmentId: "SH-48213", facilityId: "chi-01", type: "Late departure from yard", severity: "low",
    status: "closed", detectedAt: ts("06:50", "2026-11-22"), owner: "Marcus Webb", approvalId: "AP-1182",
    recommendedAction: "Monitor; no change of carrier needed",
    summary: "The vehicle left the yard later than planned; the schedule was recovered in transit.",
    factors: ["Late loading completion"],
    observations: ["ETA recovered to the original plan."],
    evidence: ["ETA history unchanged from booking"],
    confidencePct: 90,
  },
  {
    id: "EX-3063", shipmentId: "SH-48122", facilityId: "lax-04", type: "Appointment window missed", severity: "medium",
    status: "closed", detectedAt: ts("14:25", "2026-11-22"), owner: "Dev Patel", approvalId: "AP-1185",
    recommendedAction: "Approve a goodwill detention charge",
    summary: "The carrier arrived inside its window but waited at the gate; it asked for a detention charge.",
    factors: ["Gate delay at the facility", "Carrier arrived on time"],
    observations: ["Gate wait was under the facility's flag threshold.", "Charge request was reviewed and declined."],
    evidence: ["Gate timestamps (sample)"],
    confidencePct: 79,
  },
];

const shipmentById = new Map<string, ShipmentSummary>(shipmentSummaries.map((s) => [s.id, s]));

function carrierFor(shipmentId: string): string {
  return shipmentById.get(shipmentId)?.carrier ?? "Unknown carrier";
}

function toRecord(s: ExceptionSeed): ExceptionRecord {
  return {
    id: s.id,
    type: s.type,
    severity: s.severity,
    status: s.status,
    shipmentId: s.shipmentId,
    facilityId: s.facilityId,
    carrier: carrierFor(s.shipmentId),
    detectedAt: s.detectedAt,
    owner: s.owner,
    recommendedAction: s.recommendedAction,
    approvalId: s.approvalId,
  };
}

export const exceptionRecords: ExceptionRecord[] = exceptionSeeds
  .map(toRecord)
  .sort((a, b) => b.detectedAt.localeCompare(a.detectedAt));

// ------------------------------------------------------------------ approvals

interface ApprovalSeed {
  id: string;
  exceptionId: string;
  requestType: string;
  initiatedBy: string;
  requestedAction: string;
  risk: ApprovalRisk;
  status: ApprovalDecisionStatus;
  /** Minutes after the exception was detected that the request was raised. */
  raisedAfterMin?: number;
  decidedAt?: string;
  decisionReason?: string;
  context: ApprovalBusinessContext;
  rationale: string;
  evidence: string[];
  impact: string;
  confidencePct: number;
  alternatives: Omit<ApprovalAlternative, "id">[];
}

const AI = "AI Agent (simulated)";

const approvalSeeds: ApprovalSeed[] = [
  {
    id: "AP-1206", exceptionId: "EX-3094", requestType: "Reroute request", initiatedBy: AI, risk: "high", status: "pending",
    requestedAction: "Reroute SH-48090 via the southern corridor and move the LAX-D03 slot to 19:00",
    context: {
      whatHappened: "Chain restrictions at the mountain pass have stopped the vehicle at a checkpoint.",
      whyActionRequired: "The planned route may stay closed past the driver's remaining drive time, so the 16:00 dock slot cannot be met.",
      operationalImpact: "A missed slot idles the reserved dock and pushes unloading into the evening shift.",
      ifNoAction: "The shipment keeps waiting at the checkpoint and the dock slot lapses with no replacement booked.",
    },
    rationale: "The southern corridor is open in the sample advisory and fits within the driver's remaining hours with a small buffer.",
    evidence: ["Checkpoint hold reported by carrier feed (sample)", "Southern corridor shown open in the sample advisory"],
    impact: "ETA recovers to roughly 19:00 instead of an open-ended hold; adds distance and fuel cost.",
    confidencePct: 81,
    alternatives: [
      { title: "Wait for the pass to reopen", description: "Hold at the checkpoint and keep the planned route.", benefit: "No extra distance or rerouting cost.", downside: "Reopening time is unknown and the driver may run out of hours.", risk: "high" },
      { title: "Swap to a relief driver at the checkpoint", description: "Bring a second driver to continue once the pass reopens.", benefit: "Removes the driver-hours constraint.", downside: "Needs a relief driver on site, which is not confirmed.", risk: "medium" },
    ],
  },
  {
    id: "AP-1205", exceptionId: "EX-3090", requestType: "Dock reschedule", initiatedBy: AI, risk: "medium", status: "pending", raisedAfterMin: 50,
    requestedAction: "Swap the next inbound slot for SH-48126 with a lower-priority appointment",
    context: {
      whatHappened: "SH-48126 has waited in the yard queue for over an hour with all inbound docks busy.",
      whyActionRequired: "The wait is beyond the facility's dwell flag and is growing as earlier unloads overrun.",
      operationalImpact: "Longer dwell raises detention exposure and blocks yard space.",
      ifNoAction: "The vehicle waits for the next natural gap, likely past 13:30.",
    },
    rationale: "A slot swap is the smallest change that clears the queue and leaves the other carrier inside its window.",
    evidence: ["Yard queue wait above the 45 minute threshold", "Neighbouring appointment has a flexible window (sample)"],
    impact: "Dwell time falls by about 45 minutes; the other appointment moves by 30 minutes.",
    confidencePct: 74,
    alternatives: [
      { title: "Use a cross-dock door", description: "Divert unloading to a cross-dock door when one frees up.", benefit: "No other appointment is moved.", downside: "Cross-dock capacity is not free before 13:15.", risk: "medium" },
      { title: "Keep the queue order", description: "Leave the dock plan unchanged.", benefit: "No disruption to other carriers.", downside: "Dwell and detention exposure keep growing.", risk: "low" },
    ],
  },
  {
    id: "AP-1204", exceptionId: "EX-3088", requestType: "Reroute request", initiatedBy: AI, risk: "medium", status: "pending",
    requestedAction: "Reroute SH-48207 onto the alternate highway to avoid the weather advisory",
    context: {
      whatHappened: "Severe weather on the planned highway reduced speeds and pushed the ETA about four hours later.",
      whyActionRequired: "The current route may slow further, and the cross-dock slot at 13:15 is already out of reach.",
      operationalImpact: "A later arrival compresses outbound loading at the cross-dock.",
      ifNoAction: "The vehicle stays on the slow route and the delay is likely to widen.",
    },
    rationale: "The alternate route is longer but avoids the advisory area and is expected to hold speed.",
    evidence: ["ETA history shows two revisions", "Weather advisory covers the primary route (sample)"],
    impact: "ETA improves by roughly 90 minutes against the current estimate; extra distance of a few dozen miles.",
    confidencePct: 78,
    alternatives: [
      { title: "Hold at a safe stop", description: "Pause until the advisory clears, then continue.", benefit: "Lowest safety exposure.", downside: "Delay lengthens by an unknown amount.", risk: "medium" },
      { title: "Transfer the load at the next hub", description: "Move the freight to a fresh vehicle.", benefit: "Resets the driver-hours clock.", downside: "Handling cost and damage exposure.", risk: "high" },
    ],
  },
  {
    id: "AP-1203", exceptionId: "EX-3086", requestType: "Document exception", initiatedBy: "Elena Ortiz", risk: "low", status: "pending", raisedAfterMin: 20,
    requestedAction: "Start unloading SH-48137 with a documented quantity discrepancy of one line item",
    context: {
      whatHappened: "The bill of lading quantity differs from the advance ship notice for one line.",
      whyActionRequired: "The vehicle is occupying a dock while the carrier cannot be reached to correct the paperwork.",
      operationalImpact: "Holding the dock delays the next inbound arrival by about half an hour.",
      ifNoAction: "The vehicle stays on the dock until paperwork is fixed.",
    },
    rationale: "A documented exception allows unloading to proceed while the discrepancy is reconciled afterwards.",
    evidence: ["Gate check-in note: paperwork under review", "Single-line mismatch (sample)"],
    impact: "Frees the dock on time; discrepancy is reconciled after unloading.",
    confidencePct: 69,
    alternatives: [
      { title: "Hold until the carrier responds", description: "Keep the vehicle on the dock until paperwork is corrected.", benefit: "Clean paperwork before unloading.", downside: "Occupies the dock and delays other arrivals.", risk: "low" },
      { title: "Move the vehicle to the yard", description: "Clear the dock and wait in the yard.", benefit: "Frees the dock immediately.", downside: "Adds yard dwell and a second handling step.", risk: "medium" },
    ],
  },
  {
    id: "AP-1201", exceptionId: "EX-3085", requestType: "Carrier change", initiatedBy: AI, risk: "medium", status: "pending",
    requestedAction: "Reassign SH-48184 to idle vehicle VH-1051 with a driver that has hours available",
    context: {
      whatHappened: "The assigned driver is close to the hours-of-service limit.",
      whyActionRequired: "Without relief the driver must stop before the shipment can complete.",
      operationalImpact: "A forced stop delays delivery well beyond the current revised ETA.",
      ifNoAction: "The driver reaches the limit and the shipment stops until a rest period ends.",
    },
    rationale: "VH-1051 is idle at the facility with matching dry-van capacity, so the change adds little handling.",
    evidence: ["Carrier hours report (sample)", "Fleet recommendation for VH-1051"],
    impact: "Protects the ETA from a forced rest stop; carrier change fee may apply.",
    confidencePct: 72,
    alternatives: [
      { title: "Wait for the carrier's relief driver", description: "Keep the current carrier and wait for confirmation.", benefit: "No change fee.", downside: "Relief is unconfirmed and the delay is open-ended.", risk: "high" },
      { title: "Split the run", description: "Drop the trailer at a midpoint for a second driver.", benefit: "Keeps the current carrier.", downside: "Needs a midpoint yard and extra handling.", risk: "medium" },
    ],
  },
  {
    id: "AP-1198", exceptionId: "EX-3091", requestType: "Detention charge", initiatedBy: AI, risk: "high", status: "pending",
    requestedAction: "Approve a detention charge so SH-48148 can hold a dock for reefer inspection",
    context: {
      whatHappened: "The reefer unit logged a temperature reading above its range during transit.",
      whyActionRequired: "The load must be inspected before unloading, which holds the dock beyond the standard free time.",
      operationalImpact: "A held dock reduces inbound capacity at the facility during inspection.",
      ifNoAction: "The load is unloaded without inspection, risking product quality and customer claims.",
    },
    rationale: "A short detention cost is small compared with the exposure of unloading an uninspected temperature-sensitive load.",
    evidence: ["Reefer sensor trace (sample)", "Yard queue entry Q-LAX-1"],
    impact: "Adds a modest detention cost; protects the load's quality record.",
    confidencePct: 84,
    alternatives: [
      { title: "Inspect in the yard", description: "Inspect the load at the yard queue without taking a dock.", benefit: "No detention charge.", downside: "Limited tooling and weather exposure.", risk: "medium" },
      { title: "Reject the load at the gate", description: "Refuse the delivery pending carrier review.", benefit: "Avoids taking on a questionable load.", downside: "Triggers a claim and delivery failure.", risk: "high" },
    ],
  },
  {
    id: "AP-1195", exceptionId: "EX-3074", requestType: "Dock reschedule", initiatedBy: "Dev Patel", risk: "low", status: "pending",
    requestedAction: "Move the SH-48198 dock appointment to the next free slot after its current booking",
    context: {
      whatHappened: "The ETA slipped by a little over half an hour.",
      whyActionRequired: "The original appointment time will be missed.",
      operationalImpact: "A short slip only affects the one outbound dock.",
      ifNoAction: "The original slot sits idle while the vehicle waits for a new one.",
    },
    rationale: "A free slot immediately follows the booking, so moving it causes no knock-on changes.",
    evidence: ["ETA history shows a single revision", "Free slot after the current booking"],
    impact: "Keeps the dock in use with minimal idle time.",
    confidencePct: 88,
    alternatives: [
      { title: "Keep the original slot", description: "Leave the appointment as booked.", benefit: "No change for the carrier.", downside: "The slot may be wasted if the vehicle is late.", risk: "low" },
      { title: "Use the yard queue", description: "Treat the vehicle as a walk-in.", benefit: "No appointment work.", downside: "Less predictable dock assignment.", risk: "low" },
    ],
  },
  {
    id: "AP-1202", exceptionId: "EX-3079", requestType: "Document exception", initiatedBy: "Elena Ortiz", risk: "low", status: "approved", raisedAfterMin: 70,
    decidedAt: ts("09:20"),
    requestedAction: "Accept a signed delivery photo as a one-time proof-of-delivery substitute",
    context: {
      whatHappened: "A delivery scan exists for SH-48133, but the signed proof of delivery is missing.",
      whyActionRequired: "Billing cannot close without a proof-of-delivery document.",
      operationalImpact: "Open paperwork delays invoicing for the carrier and customer.",
      ifNoAction: "The shipment stays open and the invoice is held.",
    },
    rationale: "The consignee confirmed receipt and a photo is available, so a substitute document is low risk.",
    evidence: ["Delivery scan recorded", "Consignee confirmation (sample)"],
    impact: "Closes billing without waiting on the carrier.",
    confidencePct: 76,
    alternatives: [
      { title: "Keep waiting for the carrier", description: "Chase the carrier for the signed document.", benefit: "Standard document on file.", downside: "Open-ended delay to billing.", risk: "low" },
      { title: "Raise a carrier claim", description: "Escalate to the carrier's account manager.", benefit: "Creates accountability.", downside: "Slow and adversarial for a minor gap.", risk: "medium" },
    ],
  },
  {
    id: "AP-1200", exceptionId: "EX-3089", requestType: "Reroute request", initiatedBy: AI, risk: "low", status: "approved", raisedAfterMin: 45,
    decidedAt: ts("09:05"),
    requestedAction: "Accept the carrier's detour and update the planned path for SH-48169",
    context: {
      whatHappened: "The vehicle left the planned route to avoid a lane closure.",
      whyActionRequired: "The system flags unapproved route changes for review.",
      operationalImpact: "The detour moves the ETA by about fifteen minutes.",
      ifNoAction: "The shipment keeps showing as off-route.",
    },
    rationale: "The detour is small and still delivers inside the facility's arrival window.",
    evidence: ["Position trace shows detour (sample)", "ETA moved fifteen minutes"],
    impact: "Keeps tracking accurate with minimal schedule change.",
    confidencePct: 83,
    alternatives: [
      { title: "Ask the driver to return to the route", description: "Direct the driver back to the planned path.", benefit: "Matches the plan.", downside: "Adds delay and may enter the closure.", risk: "medium" },
      { title: "Escalate to the carrier", description: "Request a formal reason from the carrier.", benefit: "Better audit trail.", downside: "Out of proportion for the size of the deviation.", risk: "low" },
    ],
  },
  {
    id: "AP-1199", exceptionId: "EX-3093", requestType: "Dock reschedule", initiatedBy: "Marcus Webb", risk: "medium", status: "approved", raisedAfterMin: 50,
    decidedAt: ts("09:50"),
    requestedAction: "Keep dock CHI-D03 reserved for 15:30 and resequence origin loading to depart earlier",
    context: {
      whatHappened: "SH-48129 is held at the origin yard and departure slipped by about two and a half hours.",
      whyActionRequired: "The reserved dock window depends on a timely departure.",
      operationalImpact: "A further slip would miss the 15:30 reservation.",
      ifNoAction: "The shipment may miss the reserved window.",
    },
    rationale: "Resequencing loading is cheaper than rebooking the dock and keeps the reservation valid.",
    evidence: ["Departure slip recorded", "Dock CHI-D03 reservation"],
    impact: "Protects the 15:30 reservation without moving other appointments.",
    confidencePct: 71,
    alternatives: [
      { title: "Rebook the dock", description: "Move the reservation later.", benefit: "Gives the vehicle room.", downside: "Cascades to the next appointment.", risk: "medium" },
      { title: "Divert to a different facility", description: "Redirect the shipment to another site.", benefit: "Avoids the origin congestion impact.", downside: "Large change, with cost and complexity.", risk: "high" },
    ],
  },
  {
    id: "AP-1192", exceptionId: "EX-3069", requestType: "Dock reschedule", initiatedBy: AI, risk: "low", status: "executed", raisedAfterMin: 30,
    decidedAt: ts("07:00"),
    requestedAction: "Reassign SH-48172 to the cross-dock when it frees up",
    context: {
      whatHappened: "SH-48172 waited for an outbound dock while all outbound docks were occupied.",
      whyActionRequired: "The wait was approaching the facility's delay flag.",
      operationalImpact: "A longer wait would delay outbound loading.",
      ifNoAction: "The vehicle waits for the next outbound dock.",
    },
    rationale: "The cross-dock had spare capacity and could handle the load.",
    evidence: ["Dock reassignment (sample)", "Cross-dock idle in the morning"],
    impact: "Cut the wait to below the facility flag.",
    confidencePct: 86,
    alternatives: [
      { title: "Wait for an outbound dock", description: "Keep the original assignment.", benefit: "No change.", downside: "Longer wait.", risk: "low" },
      { title: "Defer loading to the next shift", description: "Postpone the outbound load.", benefit: "Frees capacity today.", downside: "Delays delivery.", risk: "medium" },
    ],
  },
  {
    id: "AP-1189", exceptionId: "EX-3072", requestType: "Document exception", initiatedBy: "Elena Ortiz", risk: "low", status: "executed", raisedAfterMin: 20,
    decidedAt: ts("06:15"),
    requestedAction: "Release SH-48101 after documenting the seal number mismatch",
    context: {
      whatHappened: "The seal number on the trailer did not match the paperwork.",
      whyActionRequired: "A mismatched seal normally blocks release of the load.",
      operationalImpact: "Holding the load delays outbound handling.",
      ifNoAction: "The load stays on hold at the dock.",
    },
    rationale: "Inspection and photo evidence showed a paperwork typo rather than tampering.",
    evidence: ["Inspection photo (sample)", "Corrected paperwork"],
    impact: "Released the load with a complete audit record.",
    confidencePct: 92,
    alternatives: [
      { title: "Keep the load on hold", description: "Wait for the carrier's formal correction.", benefit: "Cleanest paperwork.", downside: "Delays the load for a minor error.", risk: "low" },
      { title: "Re-seal and release", description: "Apply a new seal and release.", benefit: "Fast.", downside: "Weaker audit trail.", risk: "medium" },
    ],
  },
  {
    id: "AP-1185", exceptionId: "EX-3063", requestType: "Detention charge", initiatedBy: "Dev Patel", risk: "medium", status: "rejected", raisedAfterMin: 60,
    decidedAt: ts("16:10", "2026-11-22"), decisionReason: "Gate wait was under the facility threshold; no detention is due.",
    requestedAction: "Approve a goodwill detention charge for SH-48122",
    context: {
      whatHappened: "The carrier arrived inside its window but waited at the gate and asked for compensation.",
      whyActionRequired: "Detention requests need an approver before they go to billing.",
      operationalImpact: "A precedent could raise future detention requests.",
      ifNoAction: "The request stays open and the carrier escalates.",
    },
    rationale: "A small goodwill charge preserves the carrier relationship.",
    evidence: ["Gate timestamps (sample)"],
    impact: "Small cost; relationship benefit.",
    confidencePct: 62,
    alternatives: [
      { title: "Decline with an explanation", description: "Share the gate timestamps with the carrier.", benefit: "No cost.", downside: "May strain the relationship.", risk: "low" },
      { title: "Offer a priority slot next time", description: "Compensate in kind instead of cash.", benefit: "No charge.", downside: "Commits dock capacity.", risk: "medium" },
    ],
  },
  {
    id: "AP-1182", exceptionId: "EX-3066", requestType: "Carrier change", initiatedBy: AI, risk: "medium", status: "rejected", raisedAfterMin: 40,
    decidedAt: ts("09:30", "2026-11-22"), decisionReason: "Schedule recovered in transit; a carrier change is not needed.",
    requestedAction: "Replace the carrier for SH-48213 after a late yard departure",
    context: {
      whatHappened: "The vehicle left the yard later than planned.",
      whyActionRequired: "The model projected a missed arrival window.",
      operationalImpact: "A missed window would delay unloading.",
      ifNoAction: "The shipment continues with its current carrier.",
    },
    rationale: "A replacement carrier would protect the arrival window if the delay grew.",
    evidence: ["Late departure recorded"],
    impact: "Protects the window; adds change cost.",
    confidencePct: 58,
    alternatives: [
      { title: "Monitor the shipment", description: "Re-check the ETA in an hour.", benefit: "No cost.", downside: "Small chance the delay grows.", risk: "low" },
      { title: "Ask the carrier to expedite", description: "Request a faster routing.", benefit: "No carrier change.", downside: "May carry a surcharge.", risk: "low" },
    ],
  },
];

const exceptionById = new Map(exceptionRecords.map((e) => [e.id, e]));

function toApprovalRecord(a: ApprovalSeed): ApprovalRecord {
  const ex = exceptionById.get(a.exceptionId);
  if (!ex) throw new Error(`Mock data error: approval ${a.id} references unknown exception ${a.exceptionId}`);
  return {
    id: a.id,
    requestType: a.requestType,
    shipmentId: ex.shipmentId,
    exceptionId: ex.id,
    facilityId: ex.facilityId,
    initiatedBy: a.initiatedBy,
    requestedAction: a.requestedAction,
    risk: a.risk,
    requestedAt: shiftTimestamp(ex.detectedAt, a.raisedAfterMin ?? 55),
    status: a.status,
    decidedAt: a.decidedAt,
    decisionReason: a.decisionReason,
  };
}

export const approvalRecords: ApprovalRecord[] = approvalSeeds.map(toApprovalRecord).sort((a, b) => {
  const pendingFirst = Number(b.status === "pending") - Number(a.status === "pending");
  return pendingFirst || b.requestedAt.localeCompare(a.requestedAt);
});

// ------------------------------------------------------------------ builders

function dockContextFor(shipmentId: string, facilityId: string): string | null {
  const snap = getDockSnapshot(facilityId);
  const dock = snap.docks.find((d) => d.assignment?.shipmentId === shipmentId);
  if (dock) {
    return `Assigned to dock ${dock.id} (${dock.type}, ${dock.status}). ${dock.overrunMinutes > 0 ? `Running ${dock.overrunMinutes} min past estimated completion.` : "No overrun recorded."}`;
  }
  const queued = snap.queue.find((q) => q.shipmentId === shipmentId);
  if (queued) return `Waiting in the yard queue for an ${queued.needs} dock for ${queued.waitingMinutes} min.`;
  return null;
}

function buildTimeline(seed: ExceptionSeed, rec: ExceptionRecord, approvalAt: string | null): InvestigationEvent[] {
  const progressed = rec.status !== "open";
  const pace = seed.pace ?? 1;
  const e = (
    kind: InvestigationEvent["kind"],
    label: string,
    offset: number,
    detail: string,
    simulated = false,
  ): InvestigationEvent => ({ id: `${rec.id}-${kind}`, kind, label, at: shiftTimestamp(rec.detectedAt, Math.round(offset * pace)), detail, simulated });

  const events: InvestigationEvent[] = [
    e("detected", "Exception detected", 0, `${rec.type} flagged for ${rec.shipmentId}.`),
    e("monitoring", "Monitoring system observation", 2, seed.observations[0]),
  ];
  if (progressed) {
    events.push(
      e("investigation-started", "Investigation started", 10, `${rec.owner ?? "An operator"} began reviewing the exception.`),
      e("evidence-collected", "Evidence collected", 25, seed.observations[1] ?? "Shipment, dock and carrier data gathered."),
      e("ai-analysis", "AI analysis completed", 35, "Simulated analysis of the evidence and contributing factors.", true),
      e("recommendation", "Recommendation generated", 40, seed.recommendedAction, true),
    );
  }
  if (approvalAt) {
    events.push({
      id: `${rec.id}-approval`,
      kind: "approval-requested",
      label: "Approval requested",
      at: approvalAt,
      detail: `Approval ${rec.approvalId} raised for human review.`,
      simulated: false,
    });
  }
  return events.filter((ev) => diffMinutes(ev.at, MOCK_NOW) >= 0);
}

export function getExceptions(facilityId: FacilityScope): ExceptionSnapshot {
  const scope = normaliseScope(facilityId);
  return {
    asOf: MOCK_NOW,
    scope,
    items: scope === "all" ? exceptionRecords : exceptionRecords.filter((e) => e.facilityId === scope),
  };
}

export function getExceptionDetail(id: string): ExceptionDetail | null {
  const seed = exceptionSeeds.find((s) => s.id === id);
  const rec = exceptionById.get(id);
  const shipment = rec ? findShipmentDetail(rec.shipmentId) : null;
  if (!seed || !rec || !shipment) return null;

  const approval = rec.approvalId ? approvalRecords.find((a) => a.id === rec.approvalId) : undefined;
  const shipmentEvents = shipment.milestones
    .filter((m) => m.state === "completed" && m.at)
    .slice(-2)
    .map((m) => ({ at: m.at as string, text: m.label }));
  const revision = shipment.etaHistory[shipment.etaHistory.length - 1];
  // Only events that have already happened at the snapshot time.
  if (shipment.etaHistory.length > 1 && diffMinutes(revision.recordedAt, MOCK_NOW) >= 0) {
    shipmentEvents.push({ at: revision.recordedAt, text: `ETA revised: ${revision.reason}` });
  }

  return {
    ...rec,
    shipment,
    timeline: buildTimeline(seed, rec, approval?.requestedAt ?? null),
    evidence: {
      observations: seed.observations,
      shipmentEvents,
      delayMinutes: Math.max(0, diffMinutes(shipment.plannedEta, shipment.eta)),
      facilityContext: rec.status === "resolved" || rec.status === "closed" ? null : dockContextFor(rec.shipmentId, rec.facilityId),
    },
    investigation: {
      problemSummary: seed.summary,
      contributingFactors: seed.factors,
      suggestedAction: seed.recommendedAction,
      confidencePct: seed.confidencePct,
      supportingEvidence: seed.evidence,
    },
  };
}

export function getApprovals(facilityId: FacilityScope): ApprovalSnapshot {
  const scope = normaliseScope(facilityId);
  return {
    asOf: MOCK_NOW,
    scope,
    items: scope === "all" ? approvalRecords : approvalRecords.filter((a) => a.facilityId === scope),
  };
}

export function getApprovalDetail(id: string): ApprovalDetail | null {
  const seed = approvalSeeds.find((s) => s.id === id);
  const rec = approvalRecords.find((a) => a.id === id);
  const shipment = rec ? shipmentById.get(rec.shipmentId) : undefined;
  if (!seed || !rec || !shipment) return null;

  const recommendation: AIRecommendation = {
    action: seed.requestedAction,
    rationale: seed.rationale,
    supportingEvidence: seed.evidence,
    confidencePct: seed.confidencePct,
    expectedImpact: seed.impact,
    risk: seed.risk,
  };
  return {
    ...rec,
    shipment,
    context: seed.context,
    recommendation,
    alternatives: seed.alternatives.map((alt, i) => ({ ...alt, id: `${rec.id}-ALT-${i + 1}` })),
  };
}

// Fail fast (at module load) if the hand-written mock records drift out of sync.
function assertMockIntegrity() {
  const problems: string[] = [];
  const approvalById = new Map(approvalRecords.map((a) => [a.id, a]));
  for (const e of exceptionRecords) {
    if (!shipmentById.has(e.shipmentId)) problems.push(`${e.id}: unknown shipment ${e.shipmentId}`);
    if (!realFacilityIds.includes(e.facilityId)) problems.push(`${e.id}: unknown facility ${e.facilityId}`);
    if (e.approvalId) {
      const a = approvalById.get(e.approvalId);
      if (!a) problems.push(`${e.id}: unknown approval ${e.approvalId}`);
      else if (a.exceptionId !== e.id) problems.push(`${e.id}: approval ${a.id} points at ${a.exceptionId}`);
      else if (e.status === "awaiting-approval" && a.status !== "pending") problems.push(`${e.id}: awaiting approval but ${a.id} is ${a.status}`);
    } else if (e.status === "awaiting-approval") {
      problems.push(`${e.id}: awaiting approval without an approval record`);
    }
  }
  for (const a of approvalRecords) {
    const e = a.exceptionId ? exceptionById.get(a.exceptionId) : undefined;
    if (a.exceptionId && !e) problems.push(`${a.id}: unknown exception ${a.exceptionId}`);
    if (e && (e.approvalId !== a.id || e.shipmentId !== a.shipmentId || e.facilityId !== a.facilityId)) problems.push(`${a.id}: does not match exception ${e.id}`);
    if (!shipmentById.has(a.shipmentId)) problems.push(`${a.id}: unknown shipment ${a.shipmentId}`);
  }
  if (problems.length > 0) throw new Error(`Mock data integrity: ${problems.join("; ")}`);
}
assertMockIntegrity();

// ------------------------------------------------------------------ generated (runtime) exceptions

/**
 * Detail view for an exception created at runtime, e.g. from a driver report. There is no hand-written
 * seed for it, so every line is derived from the record, the shipment and the driver's own reports.
 */
export function buildGeneratedExceptionDetail(
  rec: ExceptionRecord,
  shipment: ShipmentSummary,
  reports: DriverExceptionRecord[],
): ExceptionDetail {
  const ordered = [...reports].sort((a, b) => a.reportedAt.localeCompare(b.reportedAt));
  const first = ordered[0];
  const reportLine = (r: DriverExceptionRecord) =>
    `${r.description} (${r.location}${r.delayMinutes > 0 ? `, about ${r.delayMinutes} min delay` : ""})`;
  const observations = ordered.length
    ? ordered.map((r) => `Driver report ${r.id}: ${reportLine(r)}`)
    : [`${rec.type} recorded for ${rec.shipmentId}.`];
  const closed = rec.status === "resolved" || rec.status === "closed";

  return {
    ...rec,
    shipment,
    timeline: [
      {
        id: `${rec.id}-detected`,
        kind: "detected",
        label: "Exception detected",
        at: rec.detectedAt,
        detail: `${rec.type} reported by the driver of ${rec.shipmentId}.`,
        simulated: false,
      },
      {
        id: `${rec.id}-monitoring`,
        kind: "monitoring",
        label: "Operations record created",
        at: shiftTimestamp(rec.detectedAt, 1),
        detail: "Created automatically from the driver report (simulated). An agent task was queued for investigation.",
        simulated: true,
      },
    ],
    evidence: {
      observations,
      shipmentEvents: ordered.map((r) => ({ at: r.reportedAt, text: `Driver report ${r.id}: ${EXCEPTION_CATEGORY_LABELS[r.category]}` })),
      delayMinutes: Math.max(0, diffMinutes(shipment.plannedEta, shipment.eta)),
      facilityContext: closed ? null : dockContextFor(rec.shipmentId, rec.facilityId),
    },
    investigation: {
      problemSummary: first
        ? `The driver reported a ${rec.type.toLowerCase()} on ${rec.shipmentId}: ${first.description}`
        : `A ${rec.type.toLowerCase()} was recorded on ${rec.shipmentId}.`,
      contributingFactors: ordered.map((r) => `Reported location: ${r.location}`),
      suggestedAction: rec.recommendedAction,
      confidencePct: 60,
      supportingEvidence: ordered.flatMap((r) => (r.notes ? [`Driver notes: ${r.notes}`] : [])),
    },
  };
}

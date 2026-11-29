// Domain types for the Driver Application. UI-facing shapes only; NOT a backend API contract.
import type { ShipmentSummary } from "@/types/operations";

export type Availability = "on-route" | "available" | "on-break" | "off-duty";

export interface DriverProfile {
  id: string;
  name: string;
  initials: string;
  carrier: string;
  vehicleId: string;
  availability: Availability;
  /** Driving hours left today under the mock hours-of-service rules. */
  hoursRemaining: number;
  /** Clearly labelled demo identity; there is no real authentication. */
  isDemoIdentity: true;
}

/** The six driver-confirmable milestones, in the only order they may happen. */
export const MILESTONE_STAGES = [
  "assigned",
  "arrived-pickup",
  "pickup-completed",
  "in-transit",
  "arrived-destination",
  "delivery-completed",
] as const;
export type MilestoneStage = (typeof MILESTONE_STAGES)[number];

export interface StageMeta {
  /** Past-tense label shown on the timeline. */
  label: string;
  /** Action label shown on the confirm button. */
  action: string;
}

export const STAGE_META: Record<MilestoneStage, StageMeta> = {
  assigned: { label: "Assigned", action: "Accept assignment" },
  "arrived-pickup": { label: "Arrived at pickup", action: "I have arrived at pickup" },
  "pickup-completed": { label: "Pickup completed", action: "Pickup is completed" },
  "in-transit": { label: "In transit", action: "I am on the road" },
  "arrived-destination": { label: "Arrived at destination", action: "I have arrived at destination" },
  "delivery-completed": { label: "Delivery completed", action: "Delivery is completed" },
};

export interface Appointment {
  facility: string;
  door: string;
  /** Naive timestamp, "YYYY-MM-DDTHH:mm:ss". */
  at: string;
  /** Minutes after `at` that the facility still accepts the truck. */
  graceMinutes: number;
}

export interface VehicleInfo {
  id: string;
  type: string;
}

export interface CargoInfo {
  description: string;
  pallets: number;
  weightLb: number;
  handling: string;
}

/** A shipment as assigned to the driver, before any session changes are applied. */
export interface DriverShipmentBase extends ShipmentSummary {
  driverId: string;
  vehicle: VehicleInfo;
  cargo: CargoInfo;
  pickup: Appointment;
  delivery: Appointment;
  initialStage: MilestoneStage;
}

export type ActivityKind = "milestone" | "eta-update" | "exception" | "chat" | "assignment";

export interface DriverActivity {
  id: string;
  shipmentId: string;
  kind: ActivityKind;
  message: string;
  at: string;
  /** True for anything created in this browser session (never sent anywhere). */
  simulated: boolean;
}

export type ExceptionCategory =
  | "vehicle-breakdown"
  | "traffic-delay"
  | "weather-delay"
  | "appointment-delay"
  | "vehicle-app-issue"
  | "other";

export const EXCEPTION_CATEGORY_LABELS: Record<ExceptionCategory, string> = {
  "vehicle-breakdown": "Vehicle breakdown",
  "traffic-delay": "Traffic delay",
  "weather-delay": "Weather delay",
  "appointment-delay": "Appointment delay",
  "vehicle-app-issue": "Vehicle or app issue",
  other: "Other",
};

export interface DriverExceptionRecord {
  id: string;
  shipmentId: string;
  category: ExceptionCategory;
  description: string;
  /** Manually entered demo text. Never read from device location. */
  location: string;
  delayMinutes: number;
  revisedEta: string | null;
  notes: string;
  reportedAt: string;
  source: "form" | "chat" | "operations";
  simulated: boolean;
  /** Operations exception this report created or was merged into. Unset on records that predate the link. */
  operationsExceptionId?: string;
  /** Agent task linked to that exception. */
  agentTaskId?: string;
}

/** A shipment with this session's changes applied. */
export interface DriverShipmentView extends DriverShipmentBase {
  stage: MilestoneStage;
  /** Stage times for completed steps; empty entries are not yet reached. */
  stageTimes: Partial<Record<MilestoneStage, string>>;
  activity: DriverActivity[];
  exceptions: DriverExceptionRecord[];
  /** Minutes the current ETA is past the delivery appointment (negative when early). */
  minutesPastAppointment: number;
  isActive: boolean;
}

// ---------------------------------------------------------------------------
// Driver AI Chat (deterministic simulation; no model, no GPS, no dispatcher link).
// ---------------------------------------------------------------------------

export type ChatScenario =
  | "breakdown"
  | "traffic"
  | "weather"
  | "dock-miss"
  | "no-dispatcher"
  | "eta-update";

export type ChatStep = "shipment" | "location" | "duration" | "confirm";

export interface ChatProposal {
  scenario: ChatScenario;
  shipmentId: string;
  category: ExceptionCategory;
  location: string;
  delayMinutes: number;
  currentEta: string;
  revisedEta: string;
  /** Minutes the revised ETA is past the delivery appointment (negative = early). */
  minutesPastAppointment: number;
  /** True when the revised ETA falls outside the appointment grace window. */
  missesAppointment: boolean;
  impact: string;
  recommendation: string;
  /** False for pure ETA updates, which add an activity entry but no exception. */
  createsException: boolean;
}

export interface ChatFlow {
  scenario: ChatScenario | null;
  step: ChatStep | null;
  shipmentId: string | null;
  location: string | null;
  delayMinutes: number | null;
  proposal: ChatProposal | null;
}

export const EMPTY_CHAT_FLOW: ChatFlow = {
  scenario: null,
  step: null,
  shipmentId: null,
  location: null,
  delayMinutes: null,
  proposal: null,
};

export type ChatCard =
  | { kind: "proposal"; proposal: ChatProposal; state: "pending" | "confirmed" | "cancelled" }
  | {
      kind: "result";
      ok: boolean;
      title: string;
      lines: string[];
      shipmentId: string | null;
      nextAction: string | null;
    }
  | { kind: "delivery"; shipmentId: string };

export interface ChatMessage {
  id: string;
  role: "driver" | "assistant";
  text: string;
  /** Naive mock-clock timestamp; null for the opening greeting. */
  at: string | null;
  quickReplies?: string[];
  card?: ChatCard;
}

/** What a confirmed chat proposal changes in the session. */
export interface ChatEffect {
  shipmentId: string;
  exception: Omit<DriverExceptionRecord, "id" | "reportedAt" | "source" | "simulated"> | null;
  newEta: string | null;
  activityMessage: string;
}

/** Pre-session history plus the mock clock's starting moment. */
export interface DriverSeed {
  /** Mock "now" at session start, "YYYY-MM-DDTHH:mm:ss". */
  now: string;
  activity: DriverActivity[];
  exceptions: DriverExceptionRecord[];
  stageTimes: Record<string, Partial<Record<MilestoneStage, string>>>;
}

export interface DriverService {
  getProfile(): Promise<DriverProfile>;
  getAssignedShipments(): Promise<DriverShipmentBase[]>;
  getShipment(id: string): Promise<DriverShipmentBase | null>;
  /** History that existed before this session started. */
  getSeed(): Promise<DriverSeed>;
}

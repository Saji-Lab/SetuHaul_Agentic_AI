// Deterministic conversation engine for the Driver AI Chat demo.
// Keyword rules and fixed arithmetic only: no model, no network, no live GPS or dispatcher link.
import { diffMinutes, formatDateTime, formatDuration, shiftTimestamp } from "@/lib/format";
import { nextStage } from "@/lib/driver-shipments";
import {
  EMPTY_CHAT_FLOW,
  STAGE_META,
  type ChatCard,
  type ChatEffect,
  type ChatFlow,
  type ChatMessage,
  type ChatProposal,
  type ChatScenario,
  type ChatStep,
  type DriverExceptionRecord,
  type DriverShipmentView,
  type ExceptionCategory,
} from "@/types/driver";

export interface ReplyDraft {
  text: string;
  quickReplies?: string[];
  card?: ChatCard;
}

export interface EngineResult {
  replies: ReplyDraft[];
  flow: ChatFlow;
  /** Set when the driver confirmed a proposal; the caller applies it to the session. */
  effect: ChatEffect | null;
  /** Set when a pending proposal card should be marked as decided. */
  resolution: "confirmed" | "cancelled" | null;
}

export const SUGGESTED_QUESTIONS = [
  "My truck has broken down.",
  "I am stuck in traffic.",
  "I will miss my dock appointment.",
  "Can you update my ETA?",
  "What should I do next?",
  "Show my next delivery.",
] as const;

export const SIMULATION_NOTICE =
  "This is a simulated demonstration. I follow fixed rules, I can't see your live location, and I can't contact a real dispatcher or reschedule a real appointment.";

interface ScenarioConfig {
  category: ExceptionCategory;
  /** Plain-language name used in descriptions and activity entries. */
  label: string;
  steps: ChatStep[];
  opening: string;
  durationQuestion: string;
  defaultMinutes: number;
  /** Extra minutes added on top of the driver's estimate (recovery, slow-down, etc.). */
  adjust: (minutes: number) => number;
  nextAction: string;
}

const roundUp15 = (n: number) => Math.ceil(n / 15) * 15;

const SCENARIOS: Record<ChatScenario, ScenarioConfig> = {
  breakdown: {
    category: "vehicle-breakdown",
    label: "Vehicle breakdown",
    steps: ["shipment", "location", "duration"],
    opening:
      "I'm sorry to hear that. Let's help you manage this. First, move to a safe spot and switch on your hazard lights if you haven't already.",
    durationQuestion: "How long do you expect the repair to take?",
    defaultMinutes: 180,
    adjust: (m) => m + 60,
    nextAction: "Stay with the vehicle, follow your carrier's breakdown procedure, and tell me when the repair is finished.",
  },
  traffic: {
    category: "traffic-delay",
    label: "Traffic delay",
    steps: ["shipment", "location", "duration"],
    opening: "Thanks for letting me know. Traffic delays are frustrating, so let's work out what it means for your delivery.",
    durationQuestion: "How long do you expect to be delayed?",
    defaultMinutes: 45,
    adjust: (m) => m,
    nextAction: "Keep driving safely. Check back with me if the delay grows by another 30 minutes.",
  },
  weather: {
    category: "weather-delay",
    label: "Weather delay",
    steps: ["shipment", "location", "duration"],
    opening: "Safety first. Please slow down and only continue if the road is safe. Let's see how this affects your delivery.",
    durationQuestion: "How long do you expect the weather disruption to last?",
    defaultMinutes: 90,
    adjust: (m) => roundUp15(m * 1.2),
    nextAction: "Drive to conditions or park somewhere safe. Update me when the road clears.",
  },
  "dock-miss": {
    category: "appointment-delay",
    label: "Appointment delay",
    steps: ["shipment", "duration"],
    opening: "Understood. Let's check how this affects your dock appointment.",
    durationQuestion: "How late do you expect to arrive at the dock?",
    defaultMinutes: 60,
    adjust: (m) => m,
    nextAction: "Keep heading to the facility. Ask the gate for the next free dock slot when you arrive.",
  },
  "no-dispatcher": {
    category: "other",
    label: "Dispatcher unreachable",
    steps: ["shipment", "location"],
    opening: "I'm sorry you can't reach your dispatcher. I can't call anyone from this demo, but I can log the problem.",
    durationQuestion: "",
    defaultMinutes: 0,
    adjust: () => 0,
    nextAction: "Try the backup dispatch line from your carrier handbook, and keep this chat open for updates.",
  },
  "eta-update": {
    category: "other",
    label: "ETA update",
    steps: ["shipment", "duration"],
    opening: "Sure, let's update your ETA.",
    durationQuestion: "How much later than the current ETA do you expect to arrive?",
    defaultMinutes: 30,
    adjust: (m) => m,
    nextAction: "Keep driving safely. Tell me again if the arrival time changes.",
  },
};

// ---------------------------------------------------------------------------
// Intent detection
// ---------------------------------------------------------------------------

type Intent = ChatScenario | "next-delivery" | "what-next" | "greeting";

const RULES: [Intent, (t: string) => boolean][] = [
  ["no-dispatcher", (t) => /dispatch/.test(t) && /(reach|contact|answer|respond|call|phone|unable|cannot|can't|cant|no )/.test(t)],
  ["breakdown", (t) => /(broke|broken|breakdown|break down|engine|tire|tyre|flat|won'?t start|overheat|mechanical)/.test(t)],
  ["dock-miss", (t) => /(dock|appointment|slot)/.test(t) && /(miss|late|won'?t make|wont make|delay)/.test(t)],
  ["weather", (t) => /(weather|snow|icy|\bice\b|storm|rain|fog|wind|flood|blizzard|chain)/.test(t)],
  ["traffic", (t) => /(traffic|jam|accident|crash|congestion|road clos|stuck|standstill|construction)/.test(t)],
  ["eta-update", (t) => /(\beta\b|arrival time|update.*time)/.test(t)],
  ["next-delivery", (t) => /(next|my).*(delivery|drop)|show.*(delivery|shipment)/.test(t)],
  ["what-next", (t) => /(what.*(next|should i do)|next step|what now)/.test(t)],
  ["greeting", (t) => /^(hi|hello|hey|good (morning|afternoon|evening))\b/.test(t)],
];

export function detectIntent(input: string): Intent | null {
  const t = input.toLowerCase().trim();
  return RULES.find(([, test]) => test(t))?.[0] ?? null;
}

// ---------------------------------------------------------------------------
// Answer parsing
// ---------------------------------------------------------------------------

const WORD_NUMBERS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, twelve: 12,
};

/** Returns minutes, "unknown" for "not sure", or null when nothing usable was found. */
export function parseMinutes(input: string): number | "unknown" | null {
  let t = input.toLowerCase().trim();
  if (/(not sure|unknown|don'?t know|no idea|unsure)/.test(t)) return "unknown";
  t = t.replace(/\b(a couple of|a couple)\b/g, "2").replace(/\b(half an hour|half hour)\b/g, "0.5 hours");
  t = t.replace(/\ban? (hour)\b/g, "1 $1").replace(/\b(one|two|three|four|five|six|seven|eight|nine|ten|twelve)\b/g, (w) => String(WORD_NUMBERS[w]));

  const hours = t.match(/(\d+(?:\.\d+)?)\s*(?:h|hr|hrs|hour|hours)\b/);
  const mins = t.match(/(\d+)\s*(?:m|min|mins|minute|minutes)\b/);
  let total: number | null = null;
  if (hours || mins) {
    total = Math.round((hours ? parseFloat(hours[1]) * 60 : 0) + (mins ? parseInt(mins[1], 10) : 0));
  } else {
    const bare = t.match(/^\D*(\d+(?:\.\d+)?)\D*$/);
    if (bare) {
      const n = parseFloat(bare[1]);
      total = Math.round(n <= 8 ? n * 60 : n);
    }
  }
  return total !== null && total > 0 ? total : null;
}

function activeShipments(shipments: DriverShipmentView[]) {
  return shipments.filter((s) => s.isActive);
}

type ShipmentMatch = { kind: "found"; shipment: DriverShipmentView } | { kind: "delivered"; id: string } | { kind: "unknown"; id: string | null };

function matchShipment(input: string, shipments: DriverShipmentView[]): ShipmentMatch {
  const id = input.match(/sh-?\s?(\d{5})/i) ?? input.match(/\b(\d{5})\b/);
  if (id) {
    const full = `SH-${id[1]}`;
    const found = shipments.find((s) => s.id === full);
    if (!found) return { kind: "unknown", id: full };
    return found.isActive ? { kind: "found", shipment: found } : { kind: "delivered", id: full };
  }
  const open = activeShipments(shipments);
  const t = input.toLowerCase();
  if (/(first|current|active|this one|my load|only|main)/.test(t)) {
    const earliest = [...open].sort((a, b) => a.eta.localeCompare(b.eta))[0];
    if (earliest) return { kind: "found", shipment: earliest };
  }
  const byCity = open.find((s) =>
    [s.origin, s.destination].some((place) => t.includes(place.split(",")[0].toLowerCase())),
  );
  return byCity ? { kind: "found", shipment: byCity } : { kind: "unknown", id: null };
}

const shipmentChips = (shipments: DriverShipmentView[]) =>
  activeShipments(shipments).map((s) => `${s.id} · ${s.origin.split(",")[0]} to ${s.destination.split(",")[0]}`);

const route = (s: DriverShipmentView) => `${s.origin} to ${s.destination}`;

// ---------------------------------------------------------------------------
// Replies
// ---------------------------------------------------------------------------

export function greeting(driverName: string): ChatMessage[] {
  return [
    {
      id: "greeting",
      role: "assistant",
      at: null,
      text: `Hi ${driverName.split(" ")[0]}, I'm the SetuHaul AI Assistant. Tell me what's happening on the road and I'll help you log it and plan the next step. ${SIMULATION_NOTICE}`,
    },
  ];
}

function questionFor(step: ChatStep, scenario: ChatScenario, shipments: DriverShipmentView[]): ReplyDraft {
  const cfg = SCENARIOS[scenario];
  switch (step) {
    case "shipment":
      return { text: "Which shipment are you carrying?", quickReplies: shipmentChips(shipments) };
    case "location":
      return {
        text:
          scenario === "no-dispatcher"
            ? "Where are you right now? Type a place or highway. I can't see your live location in this demo."
            : "Where is the truck currently? Type a place or highway. I can't see your live location in this demo.",
        quickReplies: ["Skip"],
      };
    case "duration":
      return {
        text: cfg.durationQuestion,
        quickReplies: ["30 minutes", "1 hour", "2 hours", "4 hours", "Not sure"],
      };
    default:
      return { text: "" };
  }
}

function startScenario(scenario: ChatScenario, shipments: DriverShipmentView[]): EngineResult {
  const cfg = SCENARIOS[scenario];
  const open = activeShipments(shipments);
  if (open.length === 0) {
    return {
      replies: [{ text: "You have no open shipments right now, so there is nothing to update. Ask me about your next delivery any time." }],
      flow: EMPTY_CHAT_FLOW,
      effect: null,
      resolution: null,
    };
  }
  const flow: ChatFlow = { ...EMPTY_CHAT_FLOW, scenario, step: cfg.steps[0] };
  return {
    replies: [{ text: cfg.opening }, questionFor(cfg.steps[0], scenario, shipments)],
    flow,
    effect: null,
    resolution: null,
  };
}

function buildProposal(flow: ChatFlow, shipment: DriverShipmentView): ChatProposal {
  const scenario = flow.scenario as ChatScenario;
  const cfg = SCENARIOS[scenario];
  const delay = cfg.adjust(flow.delayMinutes ?? 0);
  const revisedEta = shiftTimestamp(shipment.eta, delay);
  const past = diffMinutes(shipment.delivery.at, revisedEta);
  const misses = delay > 0 && past > shipment.delivery.graceMinutes;
  const appt = `${shipment.delivery.facility} at ${formatDateTime(shipment.delivery.at)}`;

  let impact: string;
  if (scenario === "no-dispatcher") {
    impact = "No change to your ETA. The failed contact attempt would be logged so Operations can see it.";
  } else if (misses) {
    impact = `The revised ETA of ${formatDateTime(revisedEta)} is ${formatDuration(past)} after your appointment (${appt}). That is outside the ${shipment.delivery.graceMinutes}-minute grace window, so the dock slot would likely need rescheduling.`;
  } else if (past > 0) {
    impact = `The revised ETA of ${formatDateTime(revisedEta)} is ${formatDuration(past)} after your appointment (${appt}), but inside the ${shipment.delivery.graceMinutes}-minute grace window.`;
  } else {
    impact = `The revised ETA of ${formatDateTime(revisedEta)} still meets your appointment (${appt}).`;
  }

  let recommendation: string;
  if (scenario === "no-dispatcher") {
    recommendation = "Log the dispatcher contact problem and try the backup dispatch line. (Simulated: nothing is sent.)";
  } else if (scenario === "eta-update") {
    recommendation = "Record the new ETA on the shipment so Operations sees it. (Simulated: nothing is sent.)";
  } else if (misses) {
    recommendation = `Log the ${cfg.label.toLowerCase()}, update the ETA, and flag a request to reschedule the dock appointment. (Simulated: nothing is sent.)`;
  } else {
    recommendation = `Log the ${cfg.label.toLowerCase()} and update the ETA. No dock reschedule is needed. (Simulated: nothing is sent.)`;
  }

  return {
    scenario,
    shipmentId: shipment.id,
    category: cfg.category,
    location: flow.location ?? "Not specified",
    delayMinutes: delay,
    currentEta: shipment.eta,
    revisedEta,
    minutesPastAppointment: past,
    missesAppointment: misses,
    impact,
    recommendation,
    createsException: scenario !== "eta-update",
  };
}

function proposalReply(proposal: ChatProposal, driverEstimate: number | null): ReplyDraft {
  const bits =
    proposal.scenario === "no-dispatcher"
      ? "Here's what I suggest."
      : `I used your estimate of ${driverEstimate ? formatDuration(driverEstimate) : "an assumed default"}${
          proposal.delayMinutes !== driverEstimate ? ` plus a rule-of-thumb buffer, for ${formatDuration(proposal.delayMinutes)} in total` : ""
        }. Here's what I suggest.`;
  return {
    text: bits,
    card: { kind: "proposal", proposal, state: "pending" },
    quickReplies: ["Confirm", "Cancel"],
  };
}

function advance(flow: ChatFlow, shipments: DriverShipmentView[]): EngineResult {
  const scenario = flow.scenario as ChatScenario;
  const steps = SCENARIOS[scenario].steps;
  const idx = steps.indexOf(flow.step as ChatStep);
  const nextStep = steps[idx + 1];
  if (nextStep) {
    return { replies: [questionFor(nextStep, scenario, shipments)], flow: { ...flow, step: nextStep }, effect: null, resolution: null };
  }
  const shipment = shipments.find((s) => s.id === flow.shipmentId);
  if (!shipment) return errorResult("I lost track of the shipment. Let's start again.", shipments);
  const proposal = buildProposal(flow, shipment);
  return {
    replies: [proposalReply(proposal, flow.delayMinutes)],
    flow: { ...flow, step: "confirm", proposal },
    effect: null,
    resolution: null,
  };
}

function errorResult(text: string, shipments: DriverShipmentView[]): EngineResult {
  return {
    replies: [
      {
        text,
        card: { kind: "result", ok: false, title: "Something went wrong", lines: ["Nothing was changed."], shipmentId: null, nextAction: null },
        quickReplies: activeShipments(shipments).length ? [...SUGGESTED_QUESTIONS.slice(0, 3)] : undefined,
      },
    ],
    flow: EMPTY_CHAT_FLOW,
    effect: null,
    resolution: null,
  };
}

// ---------------------------------------------------------------------------
// Public entry points
// ---------------------------------------------------------------------------

function answerStep(input: string, flow: ChatFlow, shipments: DriverShipmentView[]): EngineResult | null {
  const scenario = flow.scenario as ChatScenario;
  const cfg = SCENARIOS[scenario];

  if (flow.step === "shipment") {
    const match = matchShipment(input, shipments);
    if (match.kind === "found") {
      const s = match.shipment;
      const next = advance({ ...flow, shipmentId: s.id }, shipments);
      return { ...next, replies: [{ text: `Got it: ${s.id}, ${route(s)}.` }, ...next.replies] };
    }
    const msg =
      match.kind === "delivered"
        ? `${match.id} is already delivered, so there is nothing to update on it. Which open shipment do you mean?`
        : match.id
          ? `I couldn't find ${match.id} among your assigned shipments. Which of these are you carrying?`
          : "I didn't catch which shipment. Please type a shipment ID like SH-48213, or tap one below.";
    return { replies: [{ text: msg, quickReplies: shipmentChips(shipments) }], flow, effect: null, resolution: null };
  }

  if (flow.step === "location") {
    const text = input.trim();
    const skipped = /^skip$/i.test(text);
    if (!skipped && text.length < 3) {
      return { replies: [{ text: "Please type a place or highway, or tap Skip.", quickReplies: ["Skip"] }], flow, effect: null, resolution: null };
    }
    return advance({ ...flow, location: skipped ? "Not specified" : text }, shipments);
  }

  if (flow.step === "duration") {
    const parsed = parseMinutes(input);
    if (parsed === null || (parsed !== "unknown" && parsed > 24 * 60)) {
      return {
        replies: [{ text: parsed === null ? "I couldn't read that as a time. Try something like “90 minutes” or “2 hours”." : "That's more than 24 hours. Please give an estimate under a day.", quickReplies: questionFor("duration", scenario, shipments).quickReplies }],
        flow,
        effect: null,
        resolution: null,
      };
    }
    const minutes = parsed === "unknown" ? cfg.defaultMinutes : parsed;
    const next = advance({ ...flow, delayMinutes: minutes }, shipments);
    const ack = parsed === "unknown" ? `No problem, I'll assume ${formatDuration(minutes)} for now.` : `Noted: about ${formatDuration(minutes)}.`;
    return { ...next, replies: [{ text: ack }, ...next.replies] };
  }
  return null;
}

/** Handles one free-text or suggested-action message from the driver. Pure: the caller applies `effect`. */
export function handleMessage(input: string, flow: ChatFlow, shipments: DriverShipmentView[], driverName: string): EngineResult {
  const text = input.trim();
  const lower = text.toLowerCase();

  if (flow.scenario && /^(cancel|never ?mind|start over|stop|no thanks)\b|^no$/.test(lower)) {
    const hadProposal = flow.step === "confirm";
    return {
      replies: [{ text: "Okay, I've cancelled that. Nothing was changed. What else can I help with?", quickReplies: [...SUGGESTED_QUESTIONS.slice(0, 3)] }],
      flow: EMPTY_CHAT_FLOW,
      effect: null,
      resolution: hadProposal ? "cancelled" : null,
    };
  }

  if (flow.scenario && flow.step === "confirm") {
    if (/^(yes|y|confirm|ok|okay|go ahead|do it|sure|please do)\b/.test(lower)) return confirmProposal(flow, shipments);
    return {
      replies: [{ text: "Please confirm or cancel the proposed action above.", quickReplies: ["Confirm", "Cancel"] }],
      flow,
      effect: null,
      resolution: null,
    };
  }

  if (flow.scenario && flow.step) {
    const answered = answerStep(text, flow, shipments);
    const intent = detectIntent(text);
    // An unreadable answer that clearly names a different problem restarts the flow.
    const isRetry = answered && answered.flow === flow && intent && intent !== flow.scenario;
    if (answered && !isRetry) return answered;
  }

  const intent = detectIntent(text);
  switch (intent) {
    case "breakdown":
    case "traffic":
    case "weather":
    case "dock-miss":
    case "no-dispatcher":
    case "eta-update":
      return startScenario(intent, shipments);
    case "next-delivery":
      return nextDeliveryReply(shipments);
    case "what-next":
      return whatNextReply(shipments);
    case "greeting":
      return {
        replies: [{ text: `Hello ${driverName.split(" ")[0]}! What's happening on the road?`, quickReplies: [...SUGGESTED_QUESTIONS.slice(0, 4)] }],
        flow: EMPTY_CHAT_FLOW,
        effect: null,
        resolution: null,
      };
    default:
      return {
        replies: [
          {
            text: "I'm a simulated assistant that understands a few topics: breakdowns, traffic, weather, missed dock appointments, ETA updates and dispatcher contact problems. Try one of these:",
            quickReplies: [...SUGGESTED_QUESTIONS],
          },
        ],
        flow: EMPTY_CHAT_FLOW,
        effect: null,
        resolution: null,
      };
  }
}

function nextDeliveryReply(shipments: DriverShipmentView[]): EngineResult {
  const next = [...activeShipments(shipments)].sort((a, b) => a.eta.localeCompare(b.eta))[0];
  if (!next) {
    return { replies: [{ text: "All of your shipments are delivered. You have no upcoming deliveries." }], flow: EMPTY_CHAT_FLOW, effect: null, resolution: null };
  }
  return {
    replies: [
      {
        text: `Your next delivery is ${next.id}: ${route(next)}. Appointment ${formatDateTime(next.delivery.at)} at ${next.delivery.facility}, ${next.delivery.door}. Current ETA ${formatDateTime(next.eta)}.`,
        card: { kind: "delivery", shipmentId: next.id },
        quickReplies: ["What should I do next?", "Can you update my ETA?"],
      },
    ],
    flow: EMPTY_CHAT_FLOW,
    effect: null,
    resolution: null,
  };
}

function whatNextReply(shipments: DriverShipmentView[]): EngineResult {
  const active = [...activeShipments(shipments)].sort((a, b) => a.eta.localeCompare(b.eta))[0];
  let text: string;
  if (!active) {
    text = "All of your shipments are delivered. Check the dashboard for new assignments.";
  } else if (active.status === "delayed" && !active.exceptions.some((e) => e.source !== "operations")) {
    text = `${active.id} is running ${formatDuration(Math.max(0, diffMinutes(active.plannedEta, active.eta)))} behind plan and no delay has been reported yet. Tell me what's causing it, for example "I am stuck in traffic", and I'll log it.`;
  } else {
    const next = nextStage(active.stage);
    text = next
      ? `For ${active.id}, the next step is "${STAGE_META[next].action}". Confirm it in the shipment details when it happens. Your delivery appointment is ${formatDateTime(active.delivery.at)} at ${active.delivery.facility}.`
      : `${active.id} has no further steps.`;
  }
  return {
    replies: [{ text, quickReplies: ["Show my next delivery.", "Can you update my ETA?"] }],
    flow: EMPTY_CHAT_FLOW,
    effect: null,
    resolution: null,
  };
}

/** Confirms the pending proposal. Returns an error reply if it can no longer be applied. */
export function confirmProposal(flow: ChatFlow, shipments: DriverShipmentView[]): EngineResult {
  const p = flow.proposal;
  if (!p || flow.step !== "confirm") return errorResult("There is no pending action to confirm.", shipments);
  const shipment = shipments.find((s) => s.id === p.shipmentId);
  if (!shipment || !shipment.isActive) {
    return { ...errorResult(`I couldn't apply that: ${p.shipmentId} is no longer an open shipment.`, shipments), resolution: "cancelled" };
  }
  const label = SCENARIOS[p.scenario].label;
  const effect: ChatEffect = {
    shipmentId: p.shipmentId,
    exception: p.createsException
      ? {
          shipmentId: p.shipmentId,
          category: p.category,
          description: `${label} reported via simulated chat`,
          location: p.location,
          delayMinutes: p.delayMinutes,
          revisedEta: p.delayMinutes > 0 ? p.revisedEta : null,
          notes: p.recommendation,
        }
      : null,
    newEta: p.delayMinutes > 0 ? p.revisedEta : null,
    activityMessage:
      p.scenario === "eta-update"
        ? `ETA updated to ${formatDateTime(p.revisedEta)} via simulated chat`
        : `${label} logged via simulated chat${p.missesAppointment ? "; dock reschedule flagged (simulated)" : ""}`,
  };
  return { replies: [], flow: EMPTY_CHAT_FLOW, effect, resolution: "confirmed" };
}

/** Builds the success reply once the session has applied a confirmed effect. */
export function confirmationReply(p: ChatProposal, record: DriverExceptionRecord | null, statusLabel: string): ReplyDraft {
  const lines = [
    record ? `Exception ${record.operationsExceptionId ?? record.id} logged in Operations and queued for the Exception Resolution Agent (simulated).` : "Activity entry added (simulated; no real dispatcher is contacted).",
    p.delayMinutes > 0 ? `New ETA: ${formatDateTime(p.revisedEta)}.` : "ETA unchanged.",
    `Shipment status: ${statusLabel}.`,
  ];
  if (p.missesAppointment) lines.push("Dock reschedule flagged as a request (simulated; no real appointment was changed).");
  const nextAction = SCENARIOS[p.scenario].nextAction;
  return {
    text: "Done. I've recorded that in your shipment activity.",
    card: { kind: "result", ok: true, title: "Update recorded (simulated)", lines, shipmentId: p.shipmentId, nextAction },
    quickReplies: ["What should I do next?", "Show my next delivery."],
  };
}

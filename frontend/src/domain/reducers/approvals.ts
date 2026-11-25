import type { ApprovalDecidedEvent } from "../events";
import type { ApprovalDecisionStatus } from "@/types/operations";
import type { DomainState } from "../state";
import { accept, reject, withEntity, type HandlerOutcome } from "./result";

type Decision = ApprovalDecidedEvent["payload"]["decision"];

const TRANSITIONS: Record<Decision, { from: ApprovalDecisionStatus; to: ApprovalDecisionStatus }> = {
  approve: { from: "pending", to: "approved" },
  reject: { from: "pending", to: "rejected" },
  execute: { from: "approved", to: "executed" },
};

/** Only Pending can be approved/rejected; only Approved can be executed. Also blocks duplicate decisions. */
export function canTransitionApproval(status: ApprovalDecisionStatus, decision: Decision): boolean {
  return Object.hasOwn(TRANSITIONS, decision) && TRANSITIONS[decision].from === status;
}

export function handleApprovalDecided(state: DomainState, event: ApprovalDecidedEvent): HandlerOutcome {
  const { decision, reason } = event.payload;
  if (!Object.hasOwn(TRANSITIONS, decision)) return reject("invalid-payload", `Unknown approval decision "${String(decision)}".`);
  const current = state.approvals[event.entityId];
  if (!current) return reject("unknown-entity", `Approval ${event.entityId} does not exist.`);
  if (!canTransitionApproval(current.status, decision)) {
    return reject("invalid-transition", `Approval ${current.id} is ${current.status}; it cannot be decided with "${decision}".`);
  }
  const trimmed = typeof reason === "string" ? reason.trim() : "";
  const next = {
    ...current,
    status: TRANSITIONS[decision].to,
    decidedAt: event.at,
    // Only a rejection records a new reason; otherwise any earlier reason is kept.
    decisionReason: decision === "reject" && trimmed ? trimmed : current.decisionReason,
  };
  return accept({ ...state, approvals: withEntity(state.approvals, current.id, next) }, `Approval ${current.id} ${next.status}`);
}

import type { ApprovalDecisionStatus, ApprovalRecord } from "@/types/operations";
import type { DomainState } from "../state";

export const selectApprovals = (s: DomainState): ApprovalRecord[] => Object.values(s.approvals);

export const selectApprovalById = (s: DomainState, id: string): ApprovalRecord | undefined => s.approvals[id];

export const selectApprovalsByStatus = (s: DomainState, status: ApprovalDecisionStatus): ApprovalRecord[] =>
  selectApprovals(s).filter((a) => a.status === status);

export const selectPendingApprovals = (s: DomainState): ApprovalRecord[] => selectApprovalsByStatus(s, "pending");

export const selectApprovalsForShipment = (s: DomainState, shipmentId: string): ApprovalRecord[] =>
  selectApprovals(s).filter((a) => a.shipmentId === shipmentId);

export interface DecidedApproval {
  status: ApprovalDecisionStatus;
  decidedAt: string | undefined;
  decisionReason: string | undefined;
}

const decidedCache = new WeakMap<object, WeakMap<object, Readonly<Record<string, DecidedApproval>>>>();

/**
 * Approvals whose decision fields differ from `baseline` (normally the seed state). This is the
 * "overrides" view the approval UI already consumes; it is derived, never stored separately.
 * Memoised per (approvals, baseline approvals) pair so repeated calls return a stable reference.
 */
export function selectDecidedApprovals(s: DomainState, baseline: DomainState): Readonly<Record<string, DecidedApproval>> {
  let byBaseline = decidedCache.get(s.approvals);
  if (!byBaseline) decidedCache.set(s.approvals, (byBaseline = new WeakMap()));
  const hit = byBaseline.get(baseline.approvals);
  if (hit) return hit;
  const out: Record<string, DecidedApproval> = {};
  for (const a of Object.values(s.approvals)) {
    const b = baseline.approvals[a.id];
    if (b && (b.status !== a.status || b.decidedAt !== a.decidedAt || b.decisionReason !== a.decisionReason)) {
      out[a.id] = { status: a.status, decidedAt: a.decidedAt, decisionReason: a.decisionReason };
    }
  }
  byBaseline.set(baseline.approvals, out);
  return out;
}

"use client";

// Compatibility facade for mock approval decisions.
//
// Approvals now live in the shared domain store (`lib/demo-store.ts`); decisions are applied
// through the `approval.decided` event and persisted in sessionStorage, so they survive a reload
// in the same tab. This module keeps the original exports and signatures so the approval list,
// review page and live-status badge need no changes. Nothing here owns state.
//
// The server snapshot is always empty, so server-rendered HTML and the first client render match.
import { useSyncExternalStore } from "react";
import { canTransitionApproval } from "@/domain/reducers/approvals";
import { selectDecidedApprovals } from "@/domain/selectors/approvals";
import type { ApprovalDecisionStatus, ApprovalRecord } from "@/types/operations";
import { demoStore } from "@/lib/demo-store";
import { createSeedState } from "@/services/mocks/mock-domain-state";

export interface DecisionOverride {
  status: ApprovalDecisionStatus;
  /** Naive timestamp from the shared mock clock of when the mock decision was made. */
  decidedAt: string;
  decisionReason?: string;
}

export type Decision = "approve" | "reject" | "execute";
export type DecisionOverrides = Readonly<Record<string, DecisionOverride>>;

const EMPTY: DecisionOverrides = {};

function currentOverrides(): DecisionOverrides {
  // Derived from the shared state against the seed; memoised, so the reference is stable between changes.
  return selectDecidedApprovals(demoStore.getSnapshot(), createSeedState()) as DecisionOverrides;
}

export function useDecisionOverrides(): DecisionOverrides {
  return useSyncExternalStore(demoStore.subscribe, currentOverrides, () => EMPTY);
}

/** Returns the record with any session decision applied. */
export function applyOverride<T extends ApprovalRecord>(record: T, all: DecisionOverrides): T {
  const o = all[record.id];
  return o ? { ...record, status: o.status, decidedAt: o.decidedAt, decisionReason: o.decisionReason } : record;
}

/** Whether `decision` is allowed from `status`. Only Pending can be approved/rejected; only Approved can be executed. */
export function canDecide(status: ApprovalDecisionStatus, decision: Decision): boolean {
  return canTransitionApproval(status, decision);
}

/**
 * Records a mock decision. Returns false (and changes nothing) when the transition is not allowed
 * from the record's current status, which also blocks duplicate decisions.
 */
export function recordDecision(record: ApprovalRecord, decision: Decision, reason?: string): boolean {
  const result = demoStore.dispatch({
    type: "approval.decided",
    entityId: record.id,
    payload: { decision, reason },
  });
  return result.status === "applied";
}

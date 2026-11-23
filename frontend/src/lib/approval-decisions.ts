"use client";

// Session-only store for mock approval decisions.
//
// Decisions never leave the browser: no request is made and nothing is persisted. The store
// is module-level so the approval list, the review page and the exception detail agree after
// client-side navigation; a full page reload restores the original mock records.
// The server snapshot is always empty, so server-rendered HTML and first client render match.
import { useSyncExternalStore } from "react";
import type { ApprovalDecisionStatus, ApprovalRecord } from "@/types/operations";

export interface DecisionOverride {
  status: ApprovalDecisionStatus;
  /** Naive local timestamp of when the mock decision was made in this session. */
  decidedAt: string;
  decisionReason?: string;
}

export type Decision = "approve" | "reject" | "execute";
export type DecisionOverrides = Readonly<Record<string, DecisionOverride>>;

const EMPTY: DecisionOverrides = {};
let overrides: DecisionOverrides = EMPTY;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useDecisionOverrides(): DecisionOverrides {
  return useSyncExternalStore(subscribe, () => overrides, () => EMPTY);
}

/** Returns the record with any session decision applied. */
export function applyOverride<T extends ApprovalRecord>(record: T, all: DecisionOverrides): T {
  const o = all[record.id];
  return o ? { ...record, status: o.status, decidedAt: o.decidedAt, decisionReason: o.decisionReason } : record;
}

const transitions: Record<Decision, { from: ApprovalDecisionStatus; to: ApprovalDecisionStatus }> = {
  approve: { from: "pending", to: "approved" },
  reject: { from: "pending", to: "rejected" },
  execute: { from: "approved", to: "executed" },
};

/** Whether `decision` is allowed from `status`. Only Pending can be approved/rejected; only Approved can be executed. */
export function canDecide(status: ApprovalDecisionStatus, decision: Decision): boolean {
  return transitions[decision].from === status;
}

function localTimestamp(): string {
  const d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 19);
}

/**
 * Records a mock decision. Returns false (and changes nothing) when the transition is not allowed
 * from the record's current status, which also blocks duplicate decisions.
 */
export function recordDecision(record: ApprovalRecord, decision: Decision, reason?: string): boolean {
  const current = applyOverride(record, overrides);
  if (!canDecide(current.status, decision)) return false;
  const trimmed = reason?.trim();
  overrides = {
    ...overrides,
    [record.id]: {
      status: transitions[decision].to,
      decidedAt: localTimestamp(),
      // Keep an earlier rejection/approval reason context only for rejections.
      decisionReason: decision === "reject" && trimmed ? trimmed : current.decisionReason,
    },
  };
  listeners.forEach((l) => l());
  return true;
}

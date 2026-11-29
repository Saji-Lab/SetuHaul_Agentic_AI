"use client";

import type { ApprovalRecord } from "@/types/operations";
import { applyOverride, useDecisionOverrides } from "@/lib/approval-decisions";
import { ApprovalDecisionBadge } from "./exception-approval-shared";

/** Approval status including any mock decision made earlier in this browser session. */
export function ApprovalLiveStatus({ approval }: { approval: ApprovalRecord }) {
  const overrides = useDecisionOverrides();
  return <ApprovalDecisionBadge status={applyOverride(approval, overrides).status} />;
}

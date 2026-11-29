"use client";

import { useState } from "react";
import Link from "next/link";
import { Dialog } from "@base-ui/react/dialog";
import { Check, FlaskConical, Lock, Play, X } from "lucide-react";
import type { ApprovalDetail, Facility, FacilityScope } from "@/types/operations";
import { applyOverride, canDecide, recordDecision, useDecisionOverrides, type Decision } from "@/lib/approval-decisions";
import { formatDateTime } from "@/lib/format";
import { withFacility } from "@/lib/facility-scope";
import { ApprovalDecisionBadge, ExceptionLink, Field, MockNotice, RiskBadge, facilityName } from "./exception-approval-shared";
import { ShipmentLink, controlClass, primaryButtonClass, secondaryButtonClass } from "./facility-shared";
import { Panel } from "./panel";

const MAX_REASON = 240;

const dialogCopy: Record<Decision, { title: string; body: string; confirm: string }> = {
  approve: {
    title: "Approve this request?",
    body: "This records an approval in this browser session only. No operational action is taken and nothing is sent to a carrier or system.",
    confirm: "Confirm approval (mock)",
  },
  reject: {
    title: "Reject this request?",
    body: "This records a rejection in this browser session only. Nothing is sent to a carrier or system.",
    confirm: "Confirm rejection (mock)",
  },
  execute: {
    title: "Mark as executed (mock)?",
    body: "This only changes the status shown here to Executed (mock). No real operation is performed and no external system is called.",
    confirm: "Confirm mock execution",
  },
};

/**
 * Client Component. Wraps the server-rendered review sections (passed as `children`) with the
 * parts that depend on decision state: the overview, the status and the human decision controls.
 * Decisions live in the session-only store; reloading the page restores the original mock record.
 */
export function ApprovalReview({
  approval,
  facilities,
  scope,
  children,
}: {
  approval: ApprovalDetail;
  facilities: Facility[];
  scope: FacilityScope;
  children: React.ReactNode;
}) {
  const overrides = useDecisionOverrides();
  const live = applyOverride(approval, overrides);
  const [confirming, setConfirming] = useState<Decision | null>(null);
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState<string | null>(null);

  const confirm = () => {
    if (!confirming) return;
    const ok = recordDecision(approval, confirming, confirming === "reject" ? reason : undefined);
    setMessage(
      ok
        ? {
            approve: `Illustrative only: ${approval.id} marked Approved. No operational action was taken and no carrier or system was notified.`,
            reject: `Illustrative only: ${approval.id} marked Rejected${reason.trim() ? ` with your reason` : ""}. No carrier or system was notified.`,
            execute: `Illustrative only: ${approval.id} marked Executed (mock). Nothing was actually executed.`,
          }[confirming]
        : `${approval.id} has already been decided, so no change was made.`,
    );
    setConfirming(null);
    setReason("");
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="font-mono text-2xl font-semibold tracking-tight">{approval.id}</h1>
        <ApprovalDecisionBadge status={live.status} />
        <RiskBadge risk={approval.risk} />
      </div>

      <div role="status" aria-live="polite">
        {message && (
          <div className="flex items-start justify-between gap-3 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm text-emerald-900">
            <p>{message}</p>
            <button type="button" onClick={() => setMessage(null)} aria-label="Dismiss message" className="-m-1 rounded p-2 hover:bg-black/5 sm:p-1">
              <X className="size-4" aria-hidden />
            </button>
          </div>
        )}
      </div>

      <Panel title="Request overview">
        <dl className="grid gap-x-6 gap-y-4 px-5 py-4 sm:grid-cols-2 lg:grid-cols-3">
          <Field label="Approval ID"><span className="font-mono">{approval.id}</span></Field>
          <Field label="Request type">{approval.requestType}</Field>
          <Field label="Status"><ApprovalDecisionBadge status={live.status} /></Field>
          <Field label="Initiator">{approval.initiatedBy}</Field>
          <Field label="Requested">{formatDateTime(approval.requestedAt)}</Field>
          <Field label="Facility">{facilityName(facilities, approval.facilityId)}</Field>
          <Field label="Related shipment"><ShipmentLink id={approval.shipmentId} /></Field>
          <Field label="Related exception">
            {approval.exceptionId ? <ExceptionLink id={approval.exceptionId} scope={scope} /> : <span className="font-normal text-muted-foreground">None</span>}
          </Field>
          <Field label="Requested action"><span className="font-normal">{approval.requestedAction}</span></Field>
        </dl>
      </Panel>

      <div className="grid items-start gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">{children}</div>

        <section className="rounded-xl border border-border bg-card shadow-xs xl:sticky xl:top-20" aria-labelledby="decision-heading">
          <div className="border-b border-border px-5 py-4">
            <h2 id="decision-heading" className="text-base font-semibold">Human decision</h2>
            <p className="text-sm text-muted-foreground">A person decides. The AI only recommends.</p>
          </div>
          <div className="space-y-4 px-5 py-4">
            {live.status === "pending" ? (
              <>
                <div>
                  <label htmlFor="reject-reason" className="mb-1.5 block text-sm font-medium">
                    Rejection reason <span className="font-normal text-muted-foreground">(optional)</span>
                  </label>
                  <textarea
                    id="reject-reason"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    maxLength={MAX_REASON}
                    rows={3}
                    placeholder="Only recorded if you reject"
                    className={`${controlClass} h-auto w-full py-2`}
                  />
                  <p className="mt-1 text-xs text-muted-foreground">{reason.length}/{MAX_REASON}</p>
                </div>
                <div className="flex flex-col gap-2 sm:flex-row xl:flex-col">
                  <button type="button" onClick={() => setConfirming("approve")} className={`${primaryButtonClass} sm:flex-1`}>
                    <Check className="size-4" aria-hidden /> Approve
                  </button>
                  <button type="button" onClick={() => setConfirming("reject")} className={`${secondaryButtonClass} sm:flex-1`}>
                    <X className="size-4" aria-hidden /> Reject
                  </button>
                </div>
              </>
            ) : (
              <div className="space-y-3 text-sm">
                <p className="flex items-start gap-2">
                  <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
                  <span>This request is <span className="font-medium">{live.status === "executed" ? "executed (mock)" : live.status}</span> and is read-only. It cannot be decided again.</span>
                </p>
                {live.decidedAt && <p className="text-muted-foreground">Decision recorded {formatDateTime(live.decidedAt)}.</p>}
                {live.status === "rejected" && (
                  <p>
                    <span className="font-medium">Reason: </span>
                    {live.decisionReason ?? <span className="text-muted-foreground">No reason provided.</span>}
                  </p>
                )}
              </div>
            )}

            {canDecide(live.status, "execute") && (
              <div className="space-y-2 border-t border-border pt-4">
                <p className="flex items-start gap-1.5 text-xs text-muted-foreground">
                  <FlaskConical className="mt-0.5 size-3.5 shrink-0" aria-hidden />
                  Mock execution only changes the status shown here. Nothing is actually executed.
                </p>
                <button type="button" onClick={() => setConfirming("execute")} className={`${secondaryButtonClass} w-full`}>
                  <Play className="size-4" aria-hidden /> Mark as executed (mock)
                </button>
              </div>
            )}
            <Link
              href={withFacility("/operations/approvals", scope)}
              className="inline-block rounded text-sm font-medium text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              Back to approval queue
            </Link>
          </div>
        </section>
      </div>

      <MockNotice>
        <span className="font-medium">Mock workflow.</span> All content and decisions on this page are illustrative and
        local to this browser session.
      </MockNotice>

      <Dialog.Root open={confirming !== null} onOpenChange={(o) => !o && setConfirming(null)}>
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-50 bg-slate-900/40" />
          <Dialog.Popup className="fixed inset-x-3 top-[10vh] z-50 mx-auto max-w-md rounded-xl border border-border bg-popover p-5 shadow-xl outline-none sm:inset-x-4">
            {confirming && (
              <>
                <Dialog.Title className="text-lg font-semibold">{dialogCopy[confirming].title}</Dialog.Title>
                <Dialog.Description className="mt-1 text-sm text-muted-foreground">{dialogCopy[confirming].body}</Dialog.Description>
                <p className="mt-3 rounded-lg bg-muted px-3 py-2 text-sm">
                  <span className="font-mono">{approval.id}</span> · {approval.requestedAction}
                </p>
                {confirming === "reject" && (
                  <p className="mt-3 text-sm">
                    <span className="font-medium">Reason: </span>
                    {reason.trim() || <span className="text-muted-foreground">None provided</span>}
                  </p>
                )}
                <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                  <Dialog.Close className={secondaryButtonClass}>Cancel</Dialog.Close>
                  <button type="button" onClick={confirm} className={primaryButtonClass}>
                    {dialogCopy[confirming].confirm}
                  </button>
                </div>
              </>
            )}
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}

import Link from "next/link";
import { FlaskConical } from "lucide-react";
import type {
  ApprovalDecisionStatus,
  ApprovalRisk,
  Facility,
  ExceptionSeverity,
  ExceptionStatus,
  FacilityScope,
} from "@/types/operations";
import { withFacility } from "@/lib/facility-scope";
import { cn } from "@/lib/utils";

const badgeBase =
  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset whitespace-nowrap";

export const exceptionSeverityMeta: Record<ExceptionSeverity, { label: string; badge: string; dot: string }> = {
  critical: { label: "Critical", badge: "bg-red-100 text-red-900 ring-red-300", dot: "bg-red-600" },
  high: { label: "High", badge: "bg-orange-50 text-orange-800 ring-orange-200", dot: "bg-orange-500" },
  medium: { label: "Medium", badge: "bg-amber-50 text-amber-800 ring-amber-200", dot: "bg-amber-500" },
  low: { label: "Low", badge: "bg-slate-100 text-slate-700 ring-slate-200", dot: "bg-slate-400" },
};

export function ExceptionSeverityBadge({ severity }: { severity: ExceptionSeverity }) {
  const m = exceptionSeverityMeta[severity];
  return (
    <span className={cn(badgeBase, m.badge)}>
      <span className={cn("size-1.5 rounded-full", m.dot)} />
      {m.label}
    </span>
  );
}

export const exceptionStatusMeta: Record<ExceptionStatus, { label: string; badge: string }> = {
  open: { label: "Open", badge: "bg-blue-50 text-blue-800 ring-blue-200" },
  investigating: { label: "Investigating", badge: "bg-violet-50 text-violet-800 ring-violet-200" },
  "awaiting-approval": { label: "Awaiting approval", badge: "bg-amber-50 text-amber-800 ring-amber-200" },
  resolved: { label: "Resolved", badge: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
  closed: { label: "Closed", badge: "bg-slate-100 text-slate-700 ring-slate-300" },
};

export function ExceptionStatusBadge({ status }: { status: ExceptionStatus }) {
  const m = exceptionStatusMeta[status];
  return <span className={cn(badgeBase, m.badge)}>{m.label}</span>;
}

export const approvalDecisionMeta: Record<ApprovalDecisionStatus, { label: string; badge: string }> = {
  pending: { label: "Pending", badge: "bg-amber-50 text-amber-800 ring-amber-200" },
  approved: { label: "Approved", badge: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
  rejected: { label: "Rejected", badge: "bg-red-50 text-red-800 ring-red-200" },
  executed: { label: "Executed (mock)", badge: "bg-teal-50 text-teal-800 ring-teal-200" },
};

export function ApprovalDecisionBadge({ status }: { status: ApprovalDecisionStatus }) {
  const m = approvalDecisionMeta[status];
  return <span className={cn(badgeBase, m.badge)}>{m.label}</span>;
}

export const riskMeta: Record<ApprovalRisk, { label: string; badge: string }> = {
  low: { label: "Low risk", badge: "bg-slate-100 text-slate-700 ring-slate-200" },
  medium: { label: "Medium risk", badge: "bg-amber-50 text-amber-800 ring-amber-200" },
  high: { label: "High risk", badge: "bg-red-50 text-red-800 ring-red-200" },
};

export function RiskBadge({ risk }: { risk: ApprovalRisk }) {
  const m = riskMeta[risk];
  return <span className={cn(badgeBase, m.badge)}>{m.label}</span>;
}

/** Banner that marks content as simulated. */
export function MockNotice({ children }: { children: React.ReactNode }) {
  return (
    <div role="note" className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
      <FlaskConical className="mt-0.5 size-4 shrink-0" aria-hidden />
      <p>{children}</p>
    </div>
  );
}

/** Small inline label for simulated AI output. */
export function SimulatedTag({ children = "Simulated AI" }: { children?: React.ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-amber-900">
      <FlaskConical className="size-3" aria-hidden />
      {children}
    </span>
  );
}

/** Confidence bar, always labelled as illustrative. */
export function ConfidenceMeter({ pct }: { pct: number }) {
  return (
    <div>
      <div className="flex items-baseline gap-2">
        <span className="text-2xl font-semibold tabular-nums">{pct}%</span>
        <span className="text-xs text-muted-foreground">Illustrative mock score, not a real model output</span>
      </div>
      <div
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Illustrative confidence score"
        className="mt-2 h-2 w-full overflow-hidden rounded-full bg-muted"
      >
        <div className="h-full rounded-full bg-teal-500" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export const facilityCode = (facilities: Facility[], id: string) => facilities.find((f) => f.id === id)?.code ?? id;
export const facilityName = (facilities: Facility[], id: string) => facilities.find((f) => f.id === id)?.name ?? id;

const linkClass =
  "rounded font-mono text-[13px] font-medium text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50";

/** Links keep the current `?facility=` selection. */
export function ExceptionLink({ id, scope }: { id: string; scope: FacilityScope }) {
  return (
    <Link href={withFacility(`/operations/exceptions/${id}`, scope)} className={linkClass}>
      {id}
    </Link>
  );
}

export function ApprovalLink({ id, scope }: { id: string; scope: FacilityScope }) {
  return (
    <Link href={withFacility(`/operations/approvals/${id}`, scope)} className={linkClass}>
      {id}
    </Link>
  );
}

export function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium">{children}</dd>
    </div>
  );
}

/**
 * Tells the reader when a record sits outside the selected facility. The record is still shown,
 * because detail pages are reachable by link, but the mismatch is stated rather than hidden.
 */
export function FacilityMismatchNotice({
  scope,
  recordFacilityId,
  facilities,
}: {
  scope: FacilityScope;
  recordFacilityId: string;
  facilities: Facility[];
}) {
  if (!scope || scope === recordFacilityId) return null;
  return (
    <div role="note" className="rounded-lg border border-border bg-card px-4 py-2.5 text-sm">
      <span className="font-medium">Outside selected facility.</span> This record belongs to{" "}
      {facilityName(facilities, recordFacilityId)} ({facilityCode(facilities, recordFacilityId)}), but{" "}
      {facilityName(facilities, scope)} is selected. It is shown because it was opened directly.
    </div>
  );
}

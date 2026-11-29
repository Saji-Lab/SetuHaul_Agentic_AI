import { AlertTriangle } from "lucide-react";
import type { ApprovalStatus, Severity, ShipmentStatus } from "@/types/operations";
import { cn } from "@/lib/utils";

const badgeBase =
  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset";

export const statusMeta: Record<
  ShipmentStatus,
  { label: string; badge: string; dot: string; bar: string }
> = {
  "in-transit": {
    label: "In Transit",
    badge: "bg-blue-50 text-blue-800 ring-blue-200",
    dot: "bg-blue-500",
    bar: "bg-blue-500",
  },
  delivered: {
    label: "Delivered",
    badge: "bg-emerald-50 text-emerald-800 ring-emerald-200",
    dot: "bg-emerald-500",
    bar: "bg-emerald-500",
  },
  delayed: {
    label: "Delayed",
    badge: "bg-amber-50 text-amber-800 ring-amber-200",
    dot: "bg-amber-500",
    bar: "bg-amber-500",
  },
  scheduled: {
    label: "Scheduled",
    badge: "bg-slate-100 text-slate-700 ring-slate-200",
    dot: "bg-slate-400",
    bar: "bg-slate-400",
  },
};

export function StatusBadge({ status }: { status: ShipmentStatus }) {
  const m = statusMeta[status];
  return (
    <span className={cn(badgeBase, m.badge)}>
      <span className={cn("size-1.5 rounded-full", m.dot)} />
      {m.label}
    </span>
  );
}

const severityMeta: Record<Severity, { label: string; badge: string }> = {
  low: { label: "Low", badge: "bg-slate-100 text-slate-700 ring-slate-200" },
  medium: { label: "Medium", badge: "bg-amber-50 text-amber-800 ring-amber-200" },
  high: { label: "High", badge: "bg-red-50 text-red-800 ring-red-200" },
};

export function SeverityBadge({ severity }: { severity: Severity }) {
  const m = severityMeta[severity];
  return (
    <span className={cn(badgeBase, "gap-1 px-2", m.badge)}>
      <AlertTriangle className="size-3" aria-hidden />
      {m.label}
    </span>
  );
}

const approvalMeta: Record<ApprovalStatus, { label: string; badge: string }> = {
  "awaiting-review": { label: "Awaiting review", badge: "bg-blue-50 text-blue-800 ring-blue-200" },
  escalated: { label: "Escalated", badge: "bg-red-50 text-red-800 ring-red-200" },
  "info-requested": { label: "Info requested", badge: "bg-amber-50 text-amber-800 ring-amber-200" },
};

export function ApprovalStatusBadge({ status }: { status: ApprovalStatus }) {
  const m = approvalMeta[status];
  return <span className={cn(badgeBase, m.badge)}>{m.label}</span>;
}

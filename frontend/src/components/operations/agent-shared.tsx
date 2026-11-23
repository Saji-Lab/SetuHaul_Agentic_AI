import Link from "next/link";
import type {
  AgentActivityKind,
  AgentStatus,
  AgentTaskPriority,
  AgentTaskStatus,
  AgentToolCallStatus,
  FacilityScope,
} from "@/types/operations";
import { withFacility } from "@/lib/facility-scope";
import { cn } from "@/lib/utils";
import { ExceptionSeverityBadge } from "./exception-approval-shared";

const badgeBase =
  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset whitespace-nowrap";

export const agentStatusMeta: Record<AgentStatus, { label: string; badge: string; dot: string }> = {
  active: { label: "Active", badge: "bg-teal-50 text-teal-800 ring-teal-200", dot: "bg-teal-500" },
  idle: { label: "Idle", badge: "bg-slate-100 text-slate-700 ring-slate-300", dot: "bg-slate-400" },
  paused: { label: "Paused", badge: "bg-amber-50 text-amber-800 ring-amber-200", dot: "bg-amber-500" },
  error: { label: "Error", badge: "bg-red-50 text-red-800 ring-red-200", dot: "bg-red-500" },
};

export function AgentStatusBadge({ status }: { status: AgentStatus }) {
  const m = agentStatusMeta[status];
  return (
    <span className={cn(badgeBase, m.badge)}>
      <span className={cn("size-1.5 rounded-full", m.dot)} />
      {m.label}
    </span>
  );
}

export const taskStatusMeta: Record<AgentTaskStatus, { label: string; badge: string }> = {
  queued: { label: "Queued", badge: "bg-slate-100 text-slate-700 ring-slate-300" },
  running: { label: "Running", badge: "bg-blue-50 text-blue-800 ring-blue-200" },
  completed: { label: "Completed", badge: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
  failed: { label: "Failed", badge: "bg-red-50 text-red-800 ring-red-200" },
  "awaiting-approval": { label: "Awaiting approval", badge: "bg-amber-50 text-amber-800 ring-amber-200" },
  cancelled: { label: "Cancelled", badge: "bg-slate-100 text-slate-600 ring-slate-300" },
};

export function TaskStatusBadge({ status }: { status: AgentTaskStatus }) {
  const m = taskStatusMeta[status];
  return <span className={cn(badgeBase, m.badge)}>{m.label}</span>;
}

/** Task priority uses the exception severity scale and styling. */
export function PriorityBadge({ priority }: { priority: AgentTaskPriority }) {
  return <ExceptionSeverityBadge severity={priority} />;
}

export const toolStatusMeta: Record<AgentToolCallStatus, { label: string; badge: string }> = {
  succeeded: { label: "Succeeded", badge: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
  failed: { label: "Failed", badge: "bg-red-50 text-red-800 ring-red-200" },
  running: { label: "Running", badge: "bg-blue-50 text-blue-800 ring-blue-200" },
};

export function ToolStatusBadge({ status }: { status: AgentToolCallStatus }) {
  const m = toolStatusMeta[status];
  return <span className={cn(badgeBase, m.badge)}>{m.label}</span>;
}

export const activityKindLabel: Record<AgentActivityKind, string> = {
  "task-started": "Task started",
  "delay-detected": "Delay detected",
  "investigation-completed": "Investigation completed",
  "recommendation-generated": "Recommendation generated",
  "approval-requested": "Approval requested",
  "task-failed": "Task failed",
  "task-completed": "Task completed",
};

export const activityKindDot: Record<AgentActivityKind, string> = {
  "task-started": "bg-blue-500",
  "delay-detected": "bg-amber-500",
  "investigation-completed": "bg-violet-500",
  "recommendation-generated": "bg-teal-500",
  "approval-requested": "bg-amber-500",
  "task-failed": "bg-red-500",
  "task-completed": "bg-emerald-500",
};

const linkClass =
  "rounded font-mono text-[13px] font-medium text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50";

/** Links keep the current `?facility=` selection. */
export function AgentLink({ id, name, scope }: { id: string; name?: string; scope: FacilityScope }) {
  return (
    <Link
      href={withFacility(`/operations/agents/${id}`, scope)}
      className={name ? "rounded font-medium text-foreground outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50" : linkClass}
    >
      {name ?? id}
    </Link>
  );
}

export function TaskLink({ id, scope }: { id: string; scope: FacilityScope }) {
  return (
    <Link href={withFacility(`/operations/agent-tasks/${id}`, scope)} className={linkClass}>
      {id}
    </Link>
  );
}

/** "3h 20m" style duration from minutes, with seconds-level precision shown as "<1m". */
export function formatTaskDuration(minutes: number | null): string {
  if (minutes === null) return "—";
  if (minutes < 1) return "<1m";
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return h > 0 ? (m > 0 ? `${h}h ${m}m` : `${h}h`) : `${m}m`;
}

export function formatSeconds(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return s ? `${m}m ${s}s` : `${m}m`;
}

/** "HH:mm:ss" from a naive timestamp. */
export const timeWithSeconds = (iso: string) => iso.split("T")[1].slice(0, 8);

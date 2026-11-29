import Link from "next/link";
import { ArrowLeft, ArrowUpRight } from "lucide-react";
import type { AgentTaskDetail, Facility, FacilityScope } from "@/types/operations";
import { formatDateTime } from "@/lib/format";
import { withFacility } from "@/lib/facility-scope";
import {
  ApprovalDecisionBadge,
  ApprovalLink,
  ConfidenceMeter,
  ExceptionLink,
  ExceptionStatusBadge,
  FacilityMismatchNotice,
  Field,
  MockNotice,
  SimulatedTag,
  facilityName,
} from "./exception-approval-shared";
import { ShipmentLink } from "./facility-shared";
import { Panel } from "./panel";
import { AgentLink, PriorityBadge, TaskStatusBadge, ToolStatusBadge, formatTaskDuration, timeWithSeconds } from "./agent-shared";
import { cn } from "@/lib/utils";

export function TaskOverview({ task, facilities, scope }: { task: AgentTaskDetail; facilities: Facility[]; scope: FacilityScope }) {
  const running = task.status === "running";
  return (
    <Panel title="Task overview" description={task.result.summary}>
      <dl className="grid gap-4 p-5 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Task ID"><span className="font-mono">{task.id}</span></Field>
        <Field label="Agent">
          <AgentLink id={task.agentId} name={task.agentName} scope={scope} /> <span className="font-mono text-xs text-muted-foreground">{task.agentId}</span>
        </Field>
        <Field label="Task type">{task.type}</Field>
        <Field label="Related shipment"><ShipmentLink id={task.shipmentId} /></Field>
        <Field label="Related exception">{task.exceptionId ? <ExceptionLink id={task.exceptionId} scope={scope} /> : <span className="text-muted-foreground">None</span>}</Field>
        <Field label="Facility">{facilityName(facilities, task.facilityId)}</Field>
        <Field label="Status"><TaskStatusBadge status={task.status} /></Field>
        <Field label="Priority"><PriorityBadge priority={task.priority} /></Field>
        <Field label="Created">{formatDateTime(task.createdAt)}</Field>
        <Field label="Started">{task.startedAt ? formatDateTime(task.startedAt) : "Not started"}</Field>
        <Field label="Completed">{task.completedAt ? formatDateTime(task.completedAt) : task.status === "awaiting-approval" ? "Awaiting human decision" : "Not completed"}</Field>
        <Field label={running ? "Elapsed (to snapshot)" : "Execution duration"}>{formatTaskDuration(task.durationMinutes)}</Field>
      </dl>
    </Panel>
  );
}

const dotByState = {
  done: "bg-teal-500",
  "in-progress": "bg-blue-500",
  failed: "bg-red-500",
} as const;

export function ExecutionTimeline({ task }: { task: AgentTaskDetail }) {
  return (
    <Panel
      title="Execution timeline"
      description="Illustrative events, not an actual runtime trace"
      aside={<SimulatedTag>Illustrative</SimulatedTag>}
    >
      <ol className="px-5 py-4">
        {task.events.map((e, i) => (
          <li key={e.id} className="relative flex gap-3 pb-4 last:pb-0">
            {i < task.events.length - 1 && <span className="absolute left-[5px] top-4 h-full w-px bg-border" aria-hidden />}
            <span className={cn("relative mt-1.5 size-[11px] shrink-0 rounded-full ring-2 ring-card", dotByState[e.state])} aria-hidden />
            <div className="min-w-0 text-sm">
              <p className="font-medium">
                {e.label}
                {e.state === "in-progress" && <span className="ml-2 text-xs font-normal text-blue-700">In progress (sample)</span>}
              </p>
              <p className="text-muted-foreground">{e.detail}</p>
              <p className="mt-0.5 text-xs tabular-nums text-muted-foreground">{formatDateTime(e.at).split(", ")[0]}, {timeWithSeconds(e.at)}</p>
            </div>
          </li>
        ))}
      </ol>
    </Panel>
  );
}

export function ToolCallHistory({ task }: { task: AgentTaskDetail }) {
  return (
    <Panel
      title="Tool-call history"
      description="Illustrative tool invocations. No tool was actually executed."
      aside={<SimulatedTag>Illustrative</SimulatedTag>}
    >
      {task.toolCalls.length === 0 ? (
        <p className="px-5 py-8 text-center text-sm text-muted-foreground">No tool calls yet. The task has not started.</p>
      ) : (
        <ul className="divide-y divide-border">
          {task.toolCalls.map((c, i) => (
            <li key={c.id} className="space-y-2 px-5 py-4 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs text-muted-foreground">#{i + 1}</span>
                <span className="font-semibold">{c.toolName}</span>
                <ToolStatusBadge status={c.status} />
                <span className="ml-auto text-xs tabular-nums text-muted-foreground">
                  {c.durationMs === null ? "Duration pending" : `${c.durationMs.toLocaleString("en-US")} ms (illustrative)`}
                </span>
              </div>
              <dl className="grid gap-3 sm:grid-cols-3">
                <Field label="Purpose"><span className="font-normal">{c.purpose}</span></Field>
                <Field label="Input summary"><span className="font-normal">{c.inputSummary}</span></Field>
                <Field label="Output summary"><span className="font-normal">{c.outputSummary}</span></Field>
              </dl>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export function ResultPanel({ task }: { task: AgentTaskDetail }) {
  const r = task.result;
  return (
    <Panel title="Result and recommendation" aside={<SimulatedTag>Simulated AI</SimulatedTag>}>
      <div className="space-y-4 p-5 text-sm">
        <div>
          <p className="text-xs uppercase tracking-wide text-muted-foreground">Task result</p>
          <p className="mt-1">{r.summary}</p>
        </div>
        {r.findings.length > 0 && (
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Agent findings</p>
            <ul className="mt-1 list-disc space-y-1 pl-5">
              {r.findings.map((f) => <li key={f}>{f}</li>)}
            </ul>
          </div>
        )}
        <div>
          <p className="text-xs uppercase tracking-wide text-muted-foreground">Recommended action</p>
          <p className="mt-1 font-medium">{r.recommendedAction ?? "No recommendation was produced."}</p>
        </div>
        {r.confidencePct !== null && (
          <div>
            <p className="text-xs uppercase tracking-wide text-muted-foreground">Confidence</p>
            <div className="mt-1"><ConfidenceMeter pct={r.confidencePct} /></div>
          </div>
        )}
      </div>
    </Panel>
  );
}

const linkButton =
  "inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-sm font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50";

export function LinkedRecordsPanel({ task, scope }: { task: AgentTaskDetail; scope: FacilityScope }) {
  const { approval, exception } = task;
  return (
    <Panel title="Linked records" description="Phase 4 exception and approval for this task">
      <div className="space-y-4 p-5 text-sm">
        {exception ? (
          <div className="space-y-2">
            <p className="flex flex-wrap items-center gap-2">
              <ExceptionLink id={exception.id} scope={scope} />
              <ExceptionStatusBadge status={exception.status} />
            </p>
            <p className="text-muted-foreground">{exception.type}</p>
            <Link href={withFacility(`/operations/exceptions/${exception.id}`, scope)} className={linkButton}>
              View exception <ArrowUpRight className="size-4" aria-hidden />
            </Link>
          </div>
        ) : (
          <p className="text-muted-foreground">No exception is linked to this task.</p>
        )}
        <hr className="border-border" />
        {approval ? (
          <div className="space-y-2">
            <p className="flex flex-wrap items-center gap-2">
              <ApprovalLink id={approval.id} scope={scope} />
              <ApprovalDecisionBadge status={approval.status} />
            </p>
            <p className="text-muted-foreground">{approval.requestType}: {approval.requestedAction}</p>
            <Link href={withFacility(`/operations/approvals/${approval.id}`, scope)} className={linkButton}>
              {approval.status === "pending" ? "Review approval" : "View approval"} <ArrowUpRight className="size-4" aria-hidden />
            </Link>
            <p className="text-xs text-muted-foreground">Decisions are made in the existing approval workflow, not here.</p>
          </div>
        ) : (
          <p className="text-muted-foreground">No approval request is linked to this task.</p>
        )}
      </div>
    </Panel>
  );
}

/** The full agent task detail layout. Shared by the server page and the client fallback for generated tasks. */
export function AgentTaskDetailView({ task, facilities, scope }: { task: AgentTaskDetail; facilities: Facility[]; scope: FacilityScope }) {
  return (
    <div className="space-y-6">
      <Link
        href={withFacility("/operations/agents", scope)}
        className="inline-flex items-center gap-1.5 rounded text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <ArrowLeft className="size-4" aria-hidden /> Back to Agent Command Center
      </Link>

      <div>
        <h1 className="font-mono text-2xl font-semibold tracking-tight">{task.id}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {task.type} · {task.agentName}
        </p>
      </div>

      <FacilityMismatchNotice scope={scope} recordFacilityId={task.facilityId} facilities={facilities} />
      <MockNotice>
        <span className="font-medium">Simulated agent activity.</span> The timeline, tool calls, findings and confidence
        score are illustrative sample content, not a runtime trace or real model output. No tool was executed.
      </MockNotice>

      <div className="grid items-start gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <TaskOverview task={task} facilities={facilities} scope={scope} />
          <ResultPanel task={task} />
          <ToolCallHistory task={task} />
        </div>
        <div className="space-y-6">
          <LinkedRecordsPanel task={task} scope={scope} />
          <ExecutionTimeline task={task} />
        </div>
      </div>
    </div>
  );
}

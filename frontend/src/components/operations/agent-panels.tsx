import Link from "next/link";
import { AlertOctagon, ClipboardCheck } from "lucide-react";
import type {
  AgentActivityEvent,
  AgentSnapshot,
  AgentSummary,
  AgentTaskRecord,
  Facility,
  FacilityScope,
} from "@/types/operations";
import { formatDateTime } from "@/lib/format";
import { withFacility } from "@/lib/facility-scope";
import {
  ApprovalLink,
  ExceptionLink,
  facilityCode,
} from "./exception-approval-shared";
import { ShipmentLink, StatTile } from "./facility-shared";
import { EmptyState } from "./empty-state";
import { Panel } from "./panel";
import {
  AgentLink,
  AgentStatusBadge,
  PriorityBadge,
  TaskLink,
  activityKindDot,
  activityKindLabel,
  formatSeconds,
} from "./agent-shared";

export function AgentSummaryCards({ summary }: { summary: AgentSummary }) {
  return (
    <section aria-label="Agent summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-6">
      <StatTile label="Total agents" value={summary.totalAgents} hint="Registered in the sample set" />
      <StatTile label="Active agents" value={summary.activeAgents} tone="good" hint="Network-wide status" />
      <StatTile label="Tasks in progress" value={summary.tasksInProgress} hint="Running, in selected scope" />
      <StatTile label="Pending tasks" value={summary.pendingTasks} tone="warn" hint="Queued, not yet started" />
      <StatTile label="Failed tasks" value={summary.failedTasks} tone={summary.failedTasks > 0 ? "bad" : "default"} hint="In selected scope" />
      <StatTile
        label="Awaiting approval"
        value={summary.recommendationsAwaitingApproval}
        tone="warn"
        hint="Recommendations pending review"
      />
    </section>
  );
}

export function AgentRegistry({ agents, scope }: { agents: AgentSnapshot[]; scope: FacilityScope }) {
  return (
    <Panel
      title="Agent registry"
      description="Agent status is network-wide. Task counts follow the selected facility."
    >
      <ul className="grid gap-4 p-5 md:grid-cols-2 xl:grid-cols-3">
        {agents.map(({ agent, counts, currentTask }) => (
          <li key={agent.id} className="flex flex-col rounded-lg border border-border bg-background p-4">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="font-semibold leading-snug">
                  <AgentLink id={agent.id} name={agent.name} scope={scope} />
                </h3>
                <p className="font-mono text-xs text-muted-foreground">{agent.id}</p>
              </div>
              <AgentStatusBadge status={agent.status} />
            </div>
            <p className="mt-2 text-sm text-muted-foreground">{agent.description}</p>

            <div className="mt-3 rounded-md bg-muted/60 px-3 py-2 text-sm">
              <p className="text-xs uppercase tracking-wide text-muted-foreground">Current task</p>
              {currentTask ? (
                <p className="mt-0.5">
                  <TaskLink id={currentTask.id} scope={scope} /> · {currentTask.type}{" "}
                  <span className="text-muted-foreground">on {currentTask.shipmentId}</span>
                </p>
              ) : (
                <p className="mt-0.5 text-muted-foreground">{agent.statusNote ?? "No task running"}</p>
              )}
              {currentTask && agent.statusNote && <p className="mt-0.5 text-xs text-muted-foreground">{agent.statusNote}</p>}
            </div>

            <dl className="mt-3 grid grid-cols-3 gap-2 text-center text-xs">
              <Mini label="Running" value={counts.running} />
              <Mini label="Queued" value={counts.queued} />
              <Mini label="Awaiting" value={counts["awaiting-approval"]} />
            </dl>

            <div className="mt-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-border pt-3 text-xs text-muted-foreground">
              <span>
                Success {agent.metrics.successRatePct}% · avg {formatSeconds(agent.metrics.avgDurationSeconds)}
              </span>
              <span>
                Last run {agent.lastExecutionAt ? formatDateTime(agent.lastExecutionAt) : "never"}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

function Mini({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-md border border-border px-2 py-1.5">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-base font-semibold tabular-nums">{value}</dd>
    </div>
  );
}

export function PerformanceOverview({ agents, scope }: { agents: AgentSnapshot[]; scope: FacilityScope }) {
  return (
    <Panel title="Performance overview" description="Illustrative lifetime and 24-hour metrics, network-wide">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/60 text-xs uppercase tracking-wide text-muted-foreground">
              <th scope="col" className="px-4 py-2.5 font-medium">Agent</th>
              <th scope="col" className="px-4 py-2.5 text-right font-medium">Processed</th>
              <th scope="col" className="px-4 py-2.5 text-right font-medium">Failed</th>
              <th scope="col" className="px-4 py-2.5 font-medium">Success rate</th>
              <th scope="col" className="px-4 py-2.5 text-right font-medium">Avg duration</th>
              <th scope="col" className="px-4 py-2.5 text-right font-medium">Last 24h</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {agents.map(({ agent }) => (
              <tr key={agent.id}>
                <th scope="row" className="px-4 py-3 text-left"><AgentLink id={agent.id} name={agent.name} scope={scope} /></th>
                <td className="px-4 py-3 text-right tabular-nums">{agent.tasksProcessed.toLocaleString("en-US")}</td>
                <td className="px-4 py-3 text-right tabular-nums">{agent.tasksFailed}</td>
                <td className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <div
                      role="progressbar"
                      aria-valuenow={agent.metrics.successRatePct}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-label={`${agent.name} success rate`}
                      className="h-2 w-24 overflow-hidden rounded-full bg-muted"
                    >
                      <div className="h-full rounded-full bg-teal-500" style={{ width: `${agent.metrics.successRatePct}%` }} />
                    </div>
                    <span className="tabular-nums">{agent.metrics.successRatePct}%</span>
                  </div>
                </td>
                <td className="px-4 py-3 text-right tabular-nums">{formatSeconds(agent.metrics.avgDurationSeconds)}</td>
                <td className="px-4 py-3 text-right tabular-nums">
                  {agent.metrics.tasksLast24h}
                  {agent.metrics.failedLast24h > 0 && <span className="text-red-700"> ({agent.metrics.failedLast24h} failed)</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

export function PendingRecommendations({
  tasks,
  facilities,
  scope,
}: {
  tasks: AgentTaskRecord[];
  facilities: Facility[];
  scope: FacilityScope;
}) {
  const pending = tasks.filter((t) => t.status === "awaiting-approval");
  return (
    <Panel
      title="Pending recommendations"
      description="Simulated recommendations waiting for a person"
      aside={<span className="text-xs text-muted-foreground">{pending.length} awaiting</span>}
    >
      {pending.length === 0 ? (
        <EmptyState icon={ClipboardCheck} title="Nothing awaiting approval" description="No agent recommendation needs review for the selected facility." />
      ) : (
        <ul className="divide-y divide-border">
          {pending.map((t) => (
            <li key={t.id} className="space-y-1.5 px-5 py-3 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <TaskLink id={t.id} scope={scope} />
                <PriorityBadge priority={t.priority} />
                <span className="font-medium">{t.type}</span>
              </div>
              <p className="text-muted-foreground">{t.resultSummary}</p>
              <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
                <span>{t.agentName}</span>
                <span>{facilityCode(facilities, t.facilityId)}</span>
                <ShipmentLink id={t.shipmentId} />
                {t.exceptionId && <ExceptionLink id={t.exceptionId} scope={scope} />}
                {t.approvalId && (
                  <span>
                    Review <ApprovalLink id={t.approvalId} scope={scope} />
                  </span>
                )}
              </p>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

export function FailedAlerts({ tasks, facilities, scope }: { tasks: AgentTaskRecord[]; facilities: Facility[]; scope: FacilityScope }) {
  const failed = tasks.filter((t) => t.status === "failed");
  return (
    <Panel
      title="Failed executions"
      description="Sample failures for illustration"
      aside={<span className="text-xs text-muted-foreground">{failed.length} failed</span>}
    >
      {failed.length === 0 ? (
        <EmptyState icon={AlertOctagon} title="No failed executions" description="No agent task failed for the selected facility." />
      ) : (
        <ul className="divide-y divide-border">
          {failed.map((t) => (
            <li key={t.id} className="flex gap-3 px-5 py-3 text-sm">
              <AlertOctagon className="mt-0.5 size-4 shrink-0 text-red-600" aria-hidden />
              <div className="space-y-1">
                <p>
                  <TaskLink id={t.id} scope={scope} /> <span className="font-medium">{t.type}</span>
                </p>
                <p className="text-muted-foreground">{t.resultSummary}</p>
                <p className="text-xs text-muted-foreground">
                  {t.agentName} · {facilityCode(facilities, t.facilityId)} · {t.completedAt ? formatDateTime(t.completedAt) : ""}
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function entityHref(e: AgentActivityEvent["entity"], scope: FacilityScope) {
  const base = { task: "/operations/agent-tasks", shipment: "/operations/shipments", exception: "/operations/exceptions", approval: "/operations/approvals" }[e.kind];
  // Shipment details are not facility-scoped pages; every other target is.
  return e.kind === "shipment" ? `${base}/${e.id}` : withFacility(`${base}/${e.id}`, scope);
}

export function ActivityFeed({
  events,
  facilities,
  scope,
  limit,
}: {
  events: AgentActivityEvent[];
  facilities: Facility[];
  scope: FacilityScope;
  limit?: number;
}) {
  const shown = limit ? events.slice(0, limit) : events;
  return (
    <Panel
      title="Recent agent activity"
      description="Simulated events, newest first"
      aside={<span className="text-xs text-muted-foreground">Showing {shown.length} of {events.length}</span>}
    >
      {shown.length === 0 ? (
        <EmptyState icon={ClipboardCheck} title="No activity" description="No simulated agent activity for the selected facility." />
      ) : (
        <ol className="px-5 py-4">
          {shown.map((e, i) => (
            <li key={e.id} className="relative flex gap-3 pb-4 last:pb-0">
              {i < shown.length - 1 && <span className="absolute left-[5px] top-4 h-full w-px bg-border" aria-hidden />}
              <span className={`relative mt-1.5 size-[11px] shrink-0 rounded-full ring-2 ring-card ${activityKindDot[e.kind]}`} aria-hidden />
              <div className="min-w-0 text-sm">
                <p>
                  <span className="font-medium">{e.agentName}</span> · {e.description}
                </p>
                <p className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground">
                  <span className="font-medium text-foreground/70">{activityKindLabel[e.kind]}</span>
                  <span className="tabular-nums">{formatDateTime(e.at)}</span>
                  <span>{facilityCode(facilities, e.facilityId)}</span>
                  <Link
                    href={entityHref(e.entity, scope)}
                    className="rounded font-mono text-[13px] font-medium text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    {e.entity.id}
                  </Link>
                </p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

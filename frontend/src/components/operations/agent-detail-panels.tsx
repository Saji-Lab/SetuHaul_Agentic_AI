import { ListChecks } from "lucide-react";
import type { AgentRecord, AgentTaskRecord, Facility, FacilityScope } from "@/types/operations";
import { formatDateTime } from "@/lib/format";
import { ApprovalLink, ExceptionLink, facilityCode } from "./exception-approval-shared";
import { EmptyState } from "./empty-state";
import { ShipmentLink, StatTile, thClass } from "./facility-shared";
import { Panel } from "./panel";
import { TaskLink, TaskStatusBadge, formatSeconds, formatTaskDuration } from "./agent-shared";

export function CapabilitiesPanel({ agent }: { agent: AgentRecord }) {
  return (
    <Panel title="Capabilities" description="Logistics functions this agent supports (sample definitions)">
      <ul className="grid gap-3 p-5 sm:grid-cols-2">
        {agent.capabilities.map((c) => (
          <li key={c.id} className="rounded-lg border border-border bg-background px-4 py-3">
            <p className="font-medium">{c.label}</p>
            <p className="mt-0.5 text-sm text-muted-foreground">{c.description}</p>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

export function PerformancePanel({ agent }: { agent: AgentRecord }) {
  const m = agent.metrics;
  return (
    <section aria-label="Agent performance" className="space-y-2">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="Tasks processed" value={agent.tasksProcessed.toLocaleString("en-US")} hint={`${m.tasksLast24h} in the last 24h`} />
        <StatTile label="Success rate" value={`${m.successRatePct}%`} tone="good" hint={`${agent.tasksSucceeded.toLocaleString("en-US")} succeeded`} />
        <StatTile label="Failed executions" value={agent.tasksFailed} tone={agent.tasksFailed > 0 ? "warn" : "default"} hint={`${m.failedLast24h} in the last 24h`} />
        <StatTile label="Avg execution duration" value={formatSeconds(m.avgDurationSeconds)} hint="Per task" />
      </div>
      <p className="text-xs text-muted-foreground">Illustrative metrics for sample data, not measured from a running system.</p>
    </section>
  );
}

export function TaskHistory({
  tasks,
  totalSampleTasks,
  facilities,
  scope,
}: {
  tasks: AgentTaskRecord[];
  totalSampleTasks: number;
  facilities: Facility[];
  scope: FacilityScope;
}) {
  return (
    <Panel
      title="Task history"
      description="Sample tasks for this agent, newest first"
      aside={
        <span className="text-xs text-muted-foreground">
          {tasks.length} of {totalSampleTasks} sample tasks
        </span>
      }
    >
      {tasks.length === 0 ? (
        <EmptyState
          icon={ListChecks}
          title="No tasks in this scope"
          description={totalSampleTasks === 0 ? "This agent has no sample tasks." : "This agent has no sample tasks at the selected facility."}
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1000px] text-left text-sm">
            <thead>
              <tr className="border-b border-border bg-muted/60 text-xs uppercase tracking-wide text-muted-foreground">
                <th scope="col" className={thClass}>Task</th>
                <th scope="col" className={thClass}>Type</th>
                <th scope="col" className={thClass}>Shipment</th>
                <th scope="col" className={thClass}>Started</th>
                <th scope="col" className={thClass}>Ended</th>
                <th scope="col" className={thClass}>Status</th>
                <th scope="col" className={thClass}>Result summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {tasks.map((t) => (
                <tr key={t.id} className="align-top transition-colors hover:bg-muted/40">
                  <th scope="row" className="px-4 py-3 text-left"><TaskLink id={t.id} scope={scope} /></th>
                  <td className="px-4 py-3 font-medium">
                    {t.type}
                    <span className="mt-0.5 block text-xs font-normal text-muted-foreground">
                      {facilityCode(facilities, t.facilityId)} · {formatTaskDuration(t.durationMinutes)}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <ShipmentLink id={t.shipmentId} />
                    {t.exceptionId && <span className="mt-1 block"><ExceptionLink id={t.exceptionId} scope={scope} /></span>}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 tabular-nums">{t.startedAt ? formatDateTime(t.startedAt) : "Not started"}</td>
                  <td className="whitespace-nowrap px-4 py-3 tabular-nums">{t.completedAt ? formatDateTime(t.completedAt) : "—"}</td>
                  <td className="px-4 py-3">
                    <TaskStatusBadge status={t.status} />
                    {t.approvalId && <span className="mt-1 block text-xs"><ApprovalLink id={t.approvalId} scope={scope} /></span>}
                  </td>
                  <td className="max-w-80 px-4 py-3 text-muted-foreground">{t.resultSummary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

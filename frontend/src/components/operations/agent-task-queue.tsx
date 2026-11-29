"use client";

import { useMemo, useState } from "react";
import { ListX, Search, X } from "lucide-react";
import type { AgentRecord, AgentTaskPriority, AgentTaskRecord, AgentTaskStatus, Facility, FacilityScope } from "@/types/operations";
import { formatDateTime } from "@/lib/format";
import { useLiveAgentTasks } from "@/lib/use-live-data";
import { EmptyState } from "./empty-state";
import { exceptionSeverityMeta, facilityCode } from "./exception-approval-shared";
import { ShipmentLink, controlClass, secondaryButtonClass, thClass } from "./facility-shared";
import { Pagination } from "./pagination";
import { Panel } from "./panel";
import { AgentLink, PriorityBadge, TaskLink, TaskStatusBadge, taskStatusMeta } from "./agent-shared";

const PAGE_SIZE = 10;
const statuses = Object.keys(taskStatusMeta) as AgentTaskStatus[];
const priorities = Object.keys(exceptionSeverityMeta) as AgentTaskPriority[];

/** Client Component: owns search, filter and page state. Tasks arrive already scoped to the facility. */
export function AgentTaskQueue({
  tasks: seedTasks,
  agents,
  facilities,
  scope,
}: {
  tasks: AgentTaskRecord[];
  agents: AgentRecord[];
  facilities: Facility[];
  scope: FacilityScope;
}) {
  // Seed tasks plus tasks created this session (e.g. from a driver exception), from the shared store.
  const tasks = useLiveAgentTasks(seedTasks, scope);
  const [query, setQuery] = useState("");
  const [agentId, setAgentId] = useState("all");
  const [status, setStatus] = useState<AgentTaskStatus | "all">("all");
  const [priority, setPriority] = useState<AgentTaskPriority | "all">("all");
  const [page, setPage] = useState(1);

  const q = query.trim().toLowerCase();
  const filtered = useMemo(
    () =>
      tasks.filter(
        (t) =>
          (agentId === "all" || t.agentId === agentId) &&
          (status === "all" || t.status === status) &&
          (priority === "all" || t.priority === priority) &&
          (!q || [t.id, t.shipmentId, t.type, t.agentName, t.exceptionId ?? "", facilityCode(facilities, t.facilityId)].some((v) => v.toLowerCase().includes(q))),
      ),
    [tasks, agentId, status, priority, q, facilities],
  );

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount);
  const rows = filtered.slice((safePage - 1) * PAGE_SIZE, safePage * PAGE_SIZE);
  const isFiltered = q !== "" || agentId !== "all" || status !== "all" || priority !== "all";
  const clear = () => {
    setQuery("");
    setAgentId("all");
    setStatus("all");
    setPriority("all");
    setPage(1);
  };
  const on = <T,>(set: (v: T) => void) => (v: T) => {
    set(v);
    setPage(1);
  };

  return (
    <div className="space-y-4">
      <div className="grid gap-3 rounded-xl border border-border bg-card p-4 shadow-xs sm:grid-cols-2 lg:grid-cols-5">
        <div className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => on(setQuery)(e.target.value)}
            placeholder="Search task, shipment, exception or type"
            aria-label="Search tasks by task ID, shipment ID, exception ID, type or agent"
            className={`${controlClass} w-full pl-9 placeholder:text-muted-foreground`}
          />
        </div>
        <select value={agentId} onChange={(e) => on(setAgentId)(e.target.value)} aria-label="Filter by agent" className={controlClass}>
          <option value="all">All agents</option>
          {agents.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
        <select value={status} onChange={(e) => on(setStatus)(e.target.value as AgentTaskStatus | "all")} aria-label="Filter by status" className={controlClass}>
          <option value="all">All statuses</option>
          {statuses.map((s) => <option key={s} value={s}>{taskStatusMeta[s].label}</option>)}
        </select>
        <select value={priority} onChange={(e) => on(setPriority)(e.target.value as AgentTaskPriority | "all")} aria-label="Filter by priority" className={controlClass}>
          <option value="all">All priorities</option>
          {priorities.map((p) => <option key={p} value={p}>{exceptionSeverityMeta[p].label}</option>)}
        </select>
        <div className="sm:col-span-2 lg:col-span-5">
          <button type="button" onClick={clear} disabled={!isFiltered} className={secondaryButtonClass}>
            <X className="size-4" aria-hidden /> Clear filters
          </button>
        </div>
      </div>

      <Panel
        title="Task queue"
        description="Simulated agent tasks, newest first"
        aside={
          <span className="text-xs text-muted-foreground" aria-live="polite">
            {filtered.length} of {tasks.length} tasks
          </span>
        }
      >
        {rows.length > 0 ? (
          <>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[980px] text-left text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/60 text-xs uppercase tracking-wide text-muted-foreground">
                    <th scope="col" className={thClass}>Task</th>
                    <th scope="col" className={thClass}>Assigned agent</th>
                    <th scope="col" className={thClass}>Type</th>
                    <th scope="col" className={thClass}>Shipment</th>
                    <th scope="col" className={thClass}>Facility</th>
                    <th scope="col" className={thClass}>Priority</th>
                    <th scope="col" className={thClass}>Status</th>
                    <th scope="col" className={thClass}>Created</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {rows.map((t) => (
                    <tr key={t.id} className="align-top transition-colors hover:bg-muted/40">
                      <th scope="row" className="px-4 py-3 text-left"><TaskLink id={t.id} scope={scope} /></th>
                      <td className="px-4 py-3"><AgentLink id={t.agentId} name={t.agentName} scope={scope} /></td>
                      <td className="px-4 py-3 font-medium">{t.type}</td>
                      <td className="px-4 py-3"><ShipmentLink id={t.shipmentId} /></td>
                      <td className="px-4 py-3 font-mono text-xs text-muted-foreground">{facilityCode(facilities, t.facilityId)}</td>
                      <td className="px-4 py-3"><PriorityBadge priority={t.priority} /></td>
                      <td className="px-4 py-3"><TaskStatusBadge status={t.status} /></td>
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums">{formatDateTime(t.createdAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pagination page={safePage} pageSize={PAGE_SIZE} total={filtered.length} onPageChange={setPage} />
          </>
        ) : (
          <EmptyState
            icon={ListX}
            title="No tasks match"
            description={
              tasks.length === 0
                ? "There are no agent tasks for the selected facility."
                : "Try a different search, or clear the filters."
            }
            action={
              isFiltered ? (
                <button type="button" onClick={clear} className={`${secondaryButtonClass} mt-4`}>
                  <X className="size-4" aria-hidden /> Clear filters
                </button>
              ) : undefined
            }
          />
        )}
      </Panel>
    </div>
  );
}

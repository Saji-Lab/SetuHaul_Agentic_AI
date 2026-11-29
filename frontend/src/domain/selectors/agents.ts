import type { AgentTaskRecord } from "@/types/operations";
import type { DomainState } from "../state";

const newestFirst = (a: AgentTaskRecord, b: AgentTaskRecord) => b.createdAt.localeCompare(a.createdAt) || b.id.localeCompare(a.id);

export const selectAgentTasks = (s: DomainState): AgentTaskRecord[] => Object.values(s.agentTasks).sort(newestFirst);

export const selectAgentTaskById = (s: DomainState, id: string): AgentTaskRecord | undefined => s.agentTasks[id];

/** Every task linked to the exception, whatever its status, newest first. */
export const selectAgentTasksForException = (s: DomainState, exceptionId: string): AgentTaskRecord[] =>
  selectAgentTasks(s).filter((t) => t.exceptionId === exceptionId);

export const selectAgentTasksForShipment = (s: DomainState, shipmentId: string): AgentTaskRecord[] =>
  selectAgentTasks(s).filter((t) => t.shipmentId === shipmentId);

/** Seeded task IDs run TK-5xxx; generated IDs start at TK-6001 and continue after the highest in use. */
const TASK_ID_FLOOR = 6000;

/** Next free agent task ID (`TK-6xxx`), unique against seeded and generated tasks alike. */
export function nextAgentTaskId(s: DomainState): string {
  let max = TASK_ID_FLOOR;
  for (const id of Object.keys(s.agentTasks)) {
    const m = /^TK-(\d+)$/.exec(id);
    if (m) max = Math.max(max, Number(m[1]));
  }
  return `TK-${max + 1}`;
}

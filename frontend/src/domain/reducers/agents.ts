import type { AgentTaskStatus } from "@/types/operations";
import type { AgentTaskCreatedEvent, AgentTaskUpdatedEvent } from "../events";
import type { DomainState } from "../state";
import { accept, reject, withEntity, type HandlerOutcome } from "./result";

const NEXT: Record<AgentTaskStatus, readonly AgentTaskStatus[]> = {
  queued: ["running", "cancelled"],
  running: ["completed", "failed", "awaiting-approval", "cancelled"],
  "awaiting-approval": ["running", "completed", "failed", "cancelled"],
  completed: [],
  failed: [],
  cancelled: [],
};
const TERMINAL: readonly AgentTaskStatus[] = ["completed", "failed", "cancelled"];

export function handleAgentTaskCreated(state: DomainState, event: AgentTaskCreatedEvent): HandlerOutcome {
  const task = event.payload.task;
  if (!task || task.id !== event.entityId) return reject("invalid-payload", "Task payload must carry the task whose ID is the event's entityId.");
  if (state.agentTasks[task.id]) return reject("invalid-transition", `Agent task ${task.id} already exists.`);
  if (task.status !== "queued") return reject("invalid-payload", "A new agent task must start as queued.");
  if (!state.shipments[task.shipmentId]) return reject("unknown-entity", `Shipment ${task.shipmentId} does not exist.`);
  if (task.exceptionId !== null) {
    const ex = state.exceptions[task.exceptionId];
    if (!ex) return reject("unknown-entity", `Exception ${task.exceptionId} does not exist.`);
    if (ex.shipmentId !== task.shipmentId) return reject("invalid-payload", `Exception ${ex.id} belongs to ${ex.shipmentId}, not ${task.shipmentId}.`);
  }
  return accept({ ...state, agentTasks: withEntity(state.agentTasks, task.id, task) }, `Agent task ${task.id} created`);
}

export function handleAgentTaskUpdated(state: DomainState, event: AgentTaskUpdatedEvent): HandlerOutcome {
  const task = state.agentTasks[event.entityId];
  if (!task) return reject("unknown-entity", `Agent task ${event.entityId} does not exist.`);
  const { status, resultSummary } = event.payload;
  if (!Object.hasOwn(NEXT, status)) return reject("invalid-payload", `Unknown task status "${String(status)}".`);
  if (TERMINAL.includes(task.status)) return reject("entity-immutable", `Agent task ${task.id} is ${task.status} and cannot be changed.`);
  if (!NEXT[task.status].includes(status)) return reject("invalid-transition", `Agent task ${task.id} cannot move from ${task.status} to ${status}.`);
  const next = {
    ...task,
    status,
    startedAt: task.startedAt ?? (status === "running" ? event.at : null),
    completedAt: TERMINAL.includes(status) ? event.at : task.completedAt,
    resultSummary: resultSummary ?? task.resultSummary,
  };
  return accept({ ...state, agentTasks: withEntity(state.agentTasks, task.id, next) }, `Agent task ${task.id} ${status}`);
}

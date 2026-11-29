"use client";

import { useState } from "react";
import { FlaskConical, Pause, Play } from "lucide-react";
import type { AgentRecord, AgentStatus } from "@/types/operations";
import { formatDateTime } from "@/lib/format";
import { Field } from "./exception-approval-shared";
import { Panel } from "./panel";
import { secondaryButtonClass, primaryButtonClass } from "./facility-shared";
import { AgentStatusBadge } from "./agent-shared";

type Pending = "pause" | "resume" | null;

/**
 * Client Component. Agent overview plus mock pause/resume controls. The "simulated status" lives
 * only in this component's state: nothing is sent anywhere, no agent is stopped or started, and a
 * reload returns to the sample status.
 */
export function AgentOverview({ agent }: { agent: AgentRecord }) {
  const [status, setStatus] = useState<AgentStatus>(agent.status);
  const [pending, setPending] = useState<Pending>(null);
  const [message, setMessage] = useState<string | null>(null);

  const canPause = status === "active" || status === "idle";
  const canResume = status === "paused";
  const changed = status !== agent.status;

  const confirm = () => {
    if (pending === "pause") {
      setStatus("paused");
      setMessage(`Simulated: ${agent.name} is shown as Paused. No agent was stopped and nothing was sent to any service.`);
    } else if (pending === "resume") {
      setStatus(agent.currentTaskId ? "active" : "idle");
      setMessage(`Simulated: ${agent.name} is shown as ${agent.currentTaskId ? "Active" : "Idle"}. No agent was started and nothing was sent to any service.`);
    }
    setPending(null);
  };

  return (
    <Panel
      title="Agent overview"
      description={agent.description}
      aside={
        <div className="flex flex-col items-end gap-1">
          <AgentStatusBadge status={status} />
          {changed && <span className="text-[11px] font-medium uppercase tracking-wide text-amber-800">Simulated state</span>}
        </div>
      }
    >
      <div className="space-y-5 p-5">
        <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Field label="Agent ID"><span className="font-mono">{agent.id}</span></Field>
          <Field label="Created (mock)">{agent.createdAt}</Field>
          <Field label="Last active">{agent.lastExecutionAt ? formatDateTime(agent.lastExecutionAt) : "Never"}</Field>
          <Field label="Success rate">{agent.metrics.successRatePct}%</Field>
          <Field label="Tasks completed">{agent.tasksSucceeded.toLocaleString("en-US")}</Field>
          <Field label="Tasks processed">{agent.tasksProcessed.toLocaleString("en-US")}</Field>
          <div className="sm:col-span-2">
            <Field label="Purpose">{agent.purpose}</Field>
          </div>
        </dl>

        {agent.statusNote && (
          <p className="rounded-lg border border-border bg-muted/50 px-3 py-2 text-sm text-muted-foreground">{agent.statusNote}</p>
        )}

        <section aria-labelledby="agent-controls-heading" className="rounded-lg border border-dashed border-amber-300 bg-amber-50/50 p-4">
          <div className="flex flex-wrap items-center gap-2">
            <h3 id="agent-controls-heading" className="text-sm font-semibold">Agent controls</h3>
            <span className="inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-amber-900">
              <FlaskConical className="size-3" aria-hidden /> Simulated
            </span>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            These buttons only change the status shown on this page. They do not call a backend, and they do not stop or
            start any agent.
          </p>

          {pending ? (
            <div role="alertdialog" aria-label="Confirm simulated action" className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm">
              <span>
                {pending === "pause" ? "Show this agent as paused" : "Show this agent as resumed"}? This is a simulation.
              </span>
              <button type="button" onClick={confirm} className={primaryButtonClass} autoFocus>
                Confirm simulation
              </button>
              <button type="button" onClick={() => setPending(null)} className={secondaryButtonClass}>
                Cancel
              </button>
            </div>
          ) : (
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={() => setPending("pause")} disabled={!canPause} className={secondaryButtonClass}>
                <Pause className="size-4" aria-hidden /> Pause agent (simulated)
              </button>
              <button type="button" onClick={() => setPending("resume")} disabled={!canResume} className={secondaryButtonClass}>
                <Play className="size-4" aria-hidden /> Resume agent (simulated)
              </button>
              {changed && (
                <button
                  type="button"
                  onClick={() => {
                    setStatus(agent.status);
                    setMessage("Simulated status reset to the sample status.");
                  }}
                  className={secondaryButtonClass}
                >
                  Reset
                </button>
              )}
            </div>
          )}
          {status === "error" && (
            <p className="mt-2 text-xs text-muted-foreground">This sample agent is in an error state, so the simulated controls are disabled.</p>
          )}
          <p role="status" aria-live="polite" className="mt-3 min-h-5 text-sm font-medium text-amber-900">
            {message}
          </p>
        </section>
      </div>
    </Panel>
  );
}

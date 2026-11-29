"use client";

// Client fallback for detail pages of records created at runtime (a driver report's exception and its
// agent task). They live in the browser-tab store, which the server cannot see, so the server page hands
// off here when its own seed data has no such ID. The layout is the same view the server page renders.
import { useMemo } from "react";
import ExceptionNotFound from "@/app/operations/exceptions/[id]/not-found";
import AgentTaskNotFound from "@/app/operations/agent-tasks/[id]/not-found";
import { selectDriverDerived } from "@/domain/selectors/driver";
import { useDomainState } from "@/lib/demo-store";
import { useSessionReady } from "@/lib/driver-session";
import { buildGeneratedTaskDetail } from "@/services/mocks/mock-agent-operations";
import { buildGeneratedExceptionDetail } from "@/services/mocks/mock-exception-approval";
import type { Facility, FacilityScope } from "@/types/operations";
import { AgentTaskDetailView } from "./agent-task-panels";
import { ExceptionDetailView } from "./exception-detail-panels";

function Skeleton({ label }: { label: string }) {
  return (
    <div className="space-y-6" aria-busy="true" aria-label={label}>
      <div className="h-5 w-40 animate-pulse rounded bg-muted" />
      <div className="h-8 w-48 animate-pulse rounded bg-muted" />
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="h-64 animate-pulse rounded-xl bg-muted xl:col-span-2" />
        <div className="h-64 animate-pulse rounded-xl bg-muted" />
      </div>
    </div>
  );
}

export function GeneratedExceptionDetail({ id, facilities, scope }: { id: string; facilities: Facility[]; scope: FacilityScope }) {
  const state = useDomainState();
  const ready = useSessionReady();
  const detail = useMemo(() => {
    const rec = state.exceptions[id];
    const shipment = rec ? state.shipments[rec.shipmentId] : undefined;
    if (!rec || !shipment) return null;
    const reports = selectDriverDerived(state).exceptions.filter((r) => r.operationsExceptionId === id);
    return buildGeneratedExceptionDetail(rec, shipment, reports);
  }, [state, id]);

  // The server and the hydration pass see only seed data, so wait for the client store before judging.
  if (!ready) return <Skeleton label="Loading exception" />;
  if (!detail) return <ExceptionNotFound />;
  const approval = detail.approvalId ? (state.approvals[detail.approvalId] ?? null) : null;
  return <ExceptionDetailView exception={detail} facilities={facilities} approval={approval} scope={scope} />;
}

export function GeneratedAgentTaskDetail({ id, facilities, scope }: { id: string; facilities: Facility[]; scope: FacilityScope }) {
  const state = useDomainState();
  const ready = useSessionReady();
  const detail = useMemo(() => {
    const task = state.agentTasks[id];
    const shipment = task ? state.shipments[task.shipmentId] : undefined;
    if (!task || !shipment) return null;
    const exception = task.exceptionId ? (state.exceptions[task.exceptionId] ?? null) : null;
    return buildGeneratedTaskDetail(task, exception, shipment);
  }, [state, id]);

  if (!ready) return <Skeleton label="Loading agent task" />;
  if (!detail) return <AgentTaskNotFound />;
  return <AgentTaskDetailView task={detail} facilities={facilities} scope={scope} />;
}

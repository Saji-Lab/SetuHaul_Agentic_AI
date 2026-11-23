import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { AgentOverview } from "@/components/operations/agent-overview";
import { CapabilitiesPanel, PerformancePanel, TaskHistory } from "@/components/operations/agent-detail-panels";
import { MockNotice } from "@/components/operations/exception-approval-shared";
import { parseFacilityParam, withFacility } from "@/lib/facility-scope";
import { operationsService } from "@/services/operations";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return { title: `${decodeURIComponent(id)} · Agents · SetuHaul` };
}

// Reading `params`/`searchParams` is request-time data and must sit inside <Suspense>.
export default function AgentDetailPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <AgentDetailContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

function DetailSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading agent">
      <div className="h-5 w-40 animate-pulse rounded bg-muted" />
      <div className="h-8 w-64 animate-pulse rounded bg-muted" />
      <div className="h-64 animate-pulse rounded-xl bg-muted" />
      <div className="h-48 animate-pulse rounded-xl bg-muted" />
    </div>
  );
}

async function AgentDetailContent({ params, searchParams }: Props) {
  const { id } = await params;
  const facilityId = parseFacilityParam((await searchParams).facility);
  const [detail, facilities] = await Promise.all([
    operationsService.getAgentDetail(decodeURIComponent(id), facilityId),
    operationsService.getFacilities(),
  ]);
  if (!detail) notFound();
  const { agent } = detail;
  const scope = detail.scope === "all" ? undefined : detail.scope;
  const scopeFacility = facilities.find((f) => f.id === scope);

  return (
    <div className="space-y-6">
      <Link
        href={withFacility("/operations/agents", scope)}
        className="inline-flex items-center gap-1.5 rounded text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <ArrowLeft className="size-4" aria-hidden /> Back to Agent Command Center
      </Link>

      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{agent.name}</h1>
        <p className="mt-1 font-mono text-sm text-muted-foreground">{agent.id}</p>
      </div>

      <MockNotice>
        <span className="font-medium">Simulated agent activity.</span> This agent is a sample record and is not running.
        Metrics, tasks and controls are illustrative.
      </MockNotice>

      <AgentOverview agent={agent} />
      <PerformancePanel agent={agent} />
      <CapabilitiesPanel agent={agent} />
      {scopeFacility && (
        <p className="text-sm text-muted-foreground">
          Task history is limited to {scopeFacility.name} ({scopeFacility.code}). Agent definitions and metrics are network-wide.
        </p>
      )}
      <TaskHistory tasks={detail.tasks} totalSampleTasks={detail.totalSampleTasks} facilities={facilities} scope={scope} />
    </div>
  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import {
  ExecutionTimeline,
  LinkedRecordsPanel,
  ResultPanel,
  TaskOverview,
  ToolCallHistory,
} from "@/components/operations/agent-task-panels";
import { FacilityMismatchNotice, MockNotice } from "@/components/operations/exception-approval-shared";
import { parseFacilityParam, withFacility } from "@/lib/facility-scope";
import { operationsService } from "@/services/operations";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return { title: `${decodeURIComponent(id)} · Agent tasks · SetuHaul` };
}

// Reading `params`/`searchParams` is request-time data and must sit inside <Suspense>.
export default function AgentTaskPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <AgentTaskContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

function DetailSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading agent task">
      <div className="h-5 w-40 animate-pulse rounded bg-muted" />
      <div className="h-8 w-48 animate-pulse rounded bg-muted" />
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="h-64 animate-pulse rounded-xl bg-muted xl:col-span-2" />
        <div className="h-64 animate-pulse rounded-xl bg-muted" />
      </div>
    </div>
  );
}

async function AgentTaskContent({ params, searchParams }: Props) {
  const { id } = await params;
  const scope = parseFacilityParam((await searchParams).facility);
  const [task, facilities] = await Promise.all([
    operationsService.getAgentTaskDetail(decodeURIComponent(id)),
    operationsService.getFacilities(),
  ]);
  if (!task) notFound();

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

import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { AgentTaskDetailView } from "@/components/operations/agent-task-panels";
import { GeneratedAgentTaskDetail } from "@/components/operations/generated-record-detail";
import { isGeneratedTaskId } from "@/lib/generated-ids";
import { parseFacilityParam } from "@/lib/facility-scope";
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
  const id = decodeURIComponent((await params).id);
  const scope = parseFacilityParam((await searchParams).facility);
  const [task, facilities] = await Promise.all([
    operationsService.getAgentTaskDetail(id),
    operationsService.getFacilities(),
  ]);
  if (!task) {
    // Tasks created in this browser session (e.g. from a driver exception) exist only in the client store.
    if (isGeneratedTaskId(id)) return <GeneratedAgentTaskDetail id={id} facilities={facilities} scope={scope} />;
    notFound();
  }

  return <AgentTaskDetailView task={task} facilities={facilities} scope={scope} />;
}

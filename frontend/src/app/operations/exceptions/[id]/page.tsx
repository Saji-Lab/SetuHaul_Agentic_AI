import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { ExceptionDetailView } from "@/components/operations/exception-detail-panels";
import { GeneratedExceptionDetail } from "@/components/operations/generated-record-detail";
import { isGeneratedExceptionId } from "@/lib/generated-ids";
import { parseFacilityParam } from "@/lib/facility-scope";
import { operationsService } from "@/services/operations";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return { title: `${decodeURIComponent(id)} · Exceptions · SetuHaul` };
}

// Reading `params`/`searchParams` is request-time data and must sit inside <Suspense>.
export default function ExceptionDetailPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <ExceptionDetailContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

function DetailSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading exception">
      <div className="h-5 w-40 animate-pulse rounded bg-muted" />
      <div className="h-8 w-48 animate-pulse rounded bg-muted" />
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="h-64 animate-pulse rounded-xl bg-muted xl:col-span-2" />
        <div className="h-64 animate-pulse rounded-xl bg-muted" />
      </div>
    </div>
  );
}

async function ExceptionDetailContent({ params, searchParams }: Props) {
  const id = decodeURIComponent((await params).id);
  const scope = parseFacilityParam((await searchParams).facility);
  const [exception, facilities, approvals] = await Promise.all([
    operationsService.getExceptionDetail(id),
    operationsService.getFacilities(),
    operationsService.getApprovals(),
  ]);
  if (!exception) {
    // Exceptions created in this browser session (e.g. from a driver report) exist only in the client store.
    if (isGeneratedExceptionId(id)) return <GeneratedExceptionDetail id={id} facilities={facilities} scope={scope} />;
    notFound();
  }
  const approval = approvals.items.find((a) => a.id === exception.approvalId) ?? null;

  return <ExceptionDetailView exception={exception} facilities={facilities} approval={approval} scope={scope} />;
}

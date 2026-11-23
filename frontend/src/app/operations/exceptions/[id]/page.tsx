import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import {
  AiInvestigationPanel,
  EvidencePanel,
  ExceptionOverview,
  InvestigationTimeline,
  NextActionPanel,
  RelatedShipmentPanel,
} from "@/components/operations/exception-detail-panels";
import {
  ExceptionSeverityBadge,
  ExceptionStatusBadge,
  FacilityMismatchNotice,
  MockNotice,
} from "@/components/operations/exception-approval-shared";
import { parseFacilityParam, withFacility } from "@/lib/facility-scope";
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
  const { id } = await params;
  const scope = parseFacilityParam((await searchParams).facility);
  const [exception, facilities, approvals] = await Promise.all([
    operationsService.getExceptionDetail(decodeURIComponent(id)),
    operationsService.getFacilities(),
    operationsService.getApprovals(),
  ]);
  if (!exception) notFound();
  const approval = approvals.items.find((a) => a.id === exception.approvalId) ?? null;

  return (
    <div className="space-y-6">
      <Link
        href={withFacility("/operations/exceptions", scope)}
        className="inline-flex items-center gap-1.5 rounded text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <ArrowLeft className="size-4" aria-hidden /> Back to exceptions
      </Link>

      <div>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-mono text-2xl font-semibold tracking-tight">{exception.id}</h1>
          <ExceptionSeverityBadge severity={exception.severity} />
          <ExceptionStatusBadge status={exception.status} />
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          {exception.type} · {exception.shipmentId}
        </p>
      </div>

      <FacilityMismatchNotice scope={scope} recordFacilityId={exception.facilityId} facilities={facilities} />
      <MockNotice>
        <span className="font-medium">Illustrative data.</span> The investigation, evidence and AI analysis on this
        page are simulated sample content, not live findings or real model output.
      </MockNotice>

      <div className="grid items-start gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <ExceptionOverview exception={exception} facilities={facilities} />
          <RelatedShipmentPanel exception={exception} />
          <EvidencePanel exception={exception} />
          <AiInvestigationPanel exception={exception} />
        </div>
        <div className="space-y-6">
          <NextActionPanel exception={exception} approval={approval} scope={scope} />
          <InvestigationTimeline exception={exception} />
        </div>
      </div>
    </div>
  );
}

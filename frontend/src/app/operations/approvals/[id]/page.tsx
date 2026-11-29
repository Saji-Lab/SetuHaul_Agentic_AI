import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { ApprovalReview } from "@/components/operations/approval-review";
import {
  AlternativesPanel,
  BusinessContextPanel,
  RecommendationPanel,
} from "@/components/operations/approval-review-panels";
import { FacilityMismatchNotice } from "@/components/operations/exception-approval-shared";
import { parseFacilityParam, withFacility } from "@/lib/facility-scope";
import { operationsService } from "@/services/operations";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return { title: `${decodeURIComponent(id)} · Approvals · SetuHaul` };
}

// Reading `params`/`searchParams` is request-time data and must sit inside <Suspense>.
export default function ApprovalReviewPage({ params, searchParams }: Props) {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <ApprovalReviewContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

function DetailSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading approval">
      <div className="h-5 w-40 animate-pulse rounded bg-muted" />
      <div className="h-8 w-48 animate-pulse rounded bg-muted" />
      <div className="h-40 animate-pulse rounded-xl bg-muted" />
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="h-64 animate-pulse rounded-xl bg-muted xl:col-span-2" />
        <div className="h-64 animate-pulse rounded-xl bg-muted" />
      </div>
    </div>
  );
}

async function ApprovalReviewContent({ params, searchParams }: Props) {
  const { id } = await params;
  const scope = parseFacilityParam((await searchParams).facility);
  const [approval, facilities] = await Promise.all([
    operationsService.getApprovalDetail(decodeURIComponent(id)),
    operationsService.getFacilities(),
  ]);
  if (!approval) notFound();

  return (
    <div className="space-y-6">
      <Link
        href={withFacility("/operations/approvals", scope)}
        className="inline-flex items-center gap-1.5 rounded text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <ArrowLeft className="size-4" aria-hidden /> Back to approvals
      </Link>
      <FacilityMismatchNotice scope={scope} recordFacilityId={approval.facilityId} facilities={facilities} />
      <ApprovalReview approval={approval} facilities={facilities} scope={scope}>
        <BusinessContextPanel approval={approval} />
        <RecommendationPanel approval={approval} />
        <AlternativesPanel approval={approval} />
      </ApprovalReview>
    </div>
  );
}

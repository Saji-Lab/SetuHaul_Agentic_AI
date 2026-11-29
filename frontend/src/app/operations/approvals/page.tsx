import type { Metadata } from "next";
import { Suspense } from "react";
import { ApprovalList } from "@/components/operations/approval-list";
import { MockNotice } from "@/components/operations/exception-approval-shared";
import { PageSkeleton, ScopeBanner } from "@/components/operations/facility-shared";
import { parseFacilityParam } from "@/lib/facility-scope";
import { operationsService } from "@/services/operations";

export const metadata: Metadata = { title: "Approvals · SetuHaul" };

type Props = { searchParams: Promise<{ [key: string]: string | string[] | undefined }> };

export default function ApprovalsPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<PageSkeleton label="Loading approvals" />}>
      <ApprovalsContent searchParams={searchParams} />
    </Suspense>
  );
}

async function ApprovalsContent({ searchParams }: Props) {
  const facilityId = parseFacilityParam((await searchParams).facility);
  const [snapshot, facilities] = await Promise.all([
    operationsService.getApprovals(facilityId),
    operationsService.getFacilities(),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Approvals</h1>
        <p className="mt-1 text-sm text-muted-foreground">Review and decide requests that need a human sign-off.</p>
      </div>
      <ScopeBanner scope={snapshot.scope} facilities={facilities} asOf={snapshot.asOf} />
      <MockNotice>
        <span className="font-medium">Mock workflow.</span> Decisions are held in this browser session only and are
        lost on reload. Nothing is executed, sent to a carrier or saved to a backend.
      </MockNotice>
      <ApprovalList key={snapshot.scope} items={snapshot.items} facilities={facilities} scope={snapshot.scope === "all" ? undefined : snapshot.scope} />
    </div>
  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { ExceptionList } from "@/components/operations/exception-list";
import { MockNotice } from "@/components/operations/exception-approval-shared";
import { PageSkeleton, ScopeBanner } from "@/components/operations/facility-shared";
import { parseFacilityParam } from "@/lib/facility-scope";
import { operationsService } from "@/services/operations";

export const metadata: Metadata = { title: "Exceptions · SetuHaul" };

type Props = { searchParams: Promise<{ [key: string]: string | string[] | undefined }> };

export default function ExceptionsPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<PageSkeleton label="Loading exceptions" />}>
      <ExceptionsContent searchParams={searchParams} />
    </Suspense>
  );
}

async function ExceptionsContent({ searchParams }: Props) {
  const facilityId = parseFacilityParam((await searchParams).facility);
  const [snapshot, facilities] = await Promise.all([
    operationsService.getExceptions(facilityId),
    operationsService.getFacilities(),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Exceptions</h1>
        <p className="mt-1 text-sm text-muted-foreground">Monitor, investigate and track operational exceptions.</p>
      </div>
      <ScopeBanner scope={snapshot.scope} facilities={facilities} asOf={snapshot.asOf} />
      <MockNotice>
        <span className="font-medium">Illustrative data.</span> Exceptions, owners and recommended actions are sample
        records. Recommendations are simulated AI output and nothing here triggers operational action.
      </MockNotice>
      {/* key resets filters when the facility changes */}
      <ExceptionList key={snapshot.scope} items={snapshot.items} facilities={facilities} scope={snapshot.scope === "all" ? undefined : snapshot.scope} />
    </div>
  );
}

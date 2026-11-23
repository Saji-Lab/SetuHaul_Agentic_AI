import type { Metadata } from "next";
import { Suspense } from "react";
import { FleetScheduling } from "@/components/operations/fleet-scheduling";
import { PageSkeleton, ScopeBanner } from "@/components/operations/facility-shared";
import { parseFacilityParam } from "@/lib/facility-scope";
import { operationsService } from "@/services/operations";

export const metadata: Metadata = { title: "Fleet Scheduling · SetuHaul" };

type Props = { searchParams: Promise<{ [key: string]: string | string[] | undefined }> };

export default function FleetSchedulingPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<PageSkeleton label="Loading fleet scheduling" />}>
      <FleetSchedulingContent searchParams={searchParams} />
    </Suspense>
  );
}

async function FleetSchedulingContent({ searchParams }: Props) {
  const facilityId = parseFacilityParam((await searchParams).facility);
  const [snapshot, facilities] = await Promise.all([
    operationsService.getFleetSchedulingSnapshot(facilityId),
    operationsService.getFacilities(),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Fleet scheduling</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Fleet availability and illustrative vehicle-to-shipment recommendations.
        </p>
      </div>
      <ScopeBanner scope={snapshot.scope} facilities={facilities} asOf={snapshot.asOf} />
      {/* key resets mock decisions when the facility changes */}
      <FleetScheduling key={snapshot.scope} snapshot={snapshot} facilities={facilities} />
    </div>
  );
}

import type { Metadata } from "next";
import { Suspense } from "react";
import { FacilityOverviewView } from "@/components/operations/facility-overview";
import { PageSkeleton, ScopeBanner } from "@/components/operations/facility-shared";
import { FacilityTabs } from "@/components/operations/facility-tabs";
import { parseFacilityParam } from "@/lib/facility-scope";
import { operationsService } from "@/services/operations";

export const metadata: Metadata = { title: "Facilities · SetuHaul" };

type Props = { searchParams: Promise<{ [key: string]: string | string[] | undefined }> };

// With cacheComponents enabled, `searchParams` is request-time data and must be read inside <Suspense>.
export default function FacilitiesPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<PageSkeleton label="Loading facilities" />}>
      <FacilitiesContent searchParams={searchParams} />
    </Suspense>
  );
}

async function FacilitiesContent({ searchParams }: Props) {
  const facilityId = parseFacilityParam((await searchParams).facility);
  const [snapshot, facilities] = await Promise.all([
    operationsService.getFacilityOverview(facilityId),
    operationsService.getFacilities(),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Facilities</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Dock capacity, queue pressure and operational alerts by facility.
        </p>
      </div>
      <FacilityTabs active="overview" facilityId={facilityId} />
      <ScopeBanner scope={snapshot.scope} facilities={facilities} asOf={snapshot.asOf} />
      <FacilityOverviewView snapshot={snapshot} />
    </div>
  );
}

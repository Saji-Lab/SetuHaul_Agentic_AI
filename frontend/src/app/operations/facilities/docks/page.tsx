import type { Metadata } from "next";
import { Suspense } from "react";
import { DockMonitor } from "@/components/operations/dock-monitor";
import { PageSkeleton, ScopeBanner } from "@/components/operations/facility-shared";
import { FacilityTabs } from "@/components/operations/facility-tabs";
import { parseFacilityParam } from "@/lib/facility-scope";
import { operationsService } from "@/services/operations";

export const metadata: Metadata = { title: "Dock Monitoring · SetuHaul" };

type Props = { searchParams: Promise<{ [key: string]: string | string[] | undefined }> };

export default function DocksPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<PageSkeleton label="Loading docks" />}>
      <DocksContent searchParams={searchParams} />
    </Suspense>
  );
}

async function DocksContent({ searchParams }: Props) {
  const facilityId = parseFacilityParam((await searchParams).facility);
  const [snapshot, facilities] = await Promise.all([
    operationsService.getDockSnapshot(facilityId),
    operationsService.getFacilities(),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Dock &amp; queue monitoring</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Dock status, assignments and the vehicles waiting for a door.
        </p>
      </div>
      <FacilityTabs active="docks" facilityId={facilityId} />
      <ScopeBanner scope={snapshot.scope} facilities={facilities} asOf={snapshot.asOf} />
      {/* key resets filters when the facility changes */}
      <DockMonitor key={snapshot.scope} snapshot={snapshot} facilities={facilities} />
    </div>
  );
}

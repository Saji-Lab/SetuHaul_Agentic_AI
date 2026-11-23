import type { Metadata } from "next";
import { Suspense } from "react";
import { AppointmentWorkflow } from "@/components/operations/appointment-workflow";
import { PageSkeleton, ScopeBanner } from "@/components/operations/facility-shared";
import { parseFacilityParam } from "@/lib/facility-scope";
import { operationsService } from "@/services/operations";

export const metadata: Metadata = { title: "Appointments · SetuHaul" };

type Props = { searchParams: Promise<{ [key: string]: string | string[] | undefined }> };

export default function AppointmentsPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<PageSkeleton label="Loading appointments" />}>
      <AppointmentsContent searchParams={searchParams} />
    </Suspense>
  );
}

async function AppointmentsContent({ searchParams }: Props) {
  const facilityId = parseFacilityParam((await searchParams).facility);
  const [snapshot, facilities] = await Promise.all([
    operationsService.getAppointmentRequests(facilityId),
    operationsService.getFacilities(),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Appointment requests</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Carrier dock-appointment requests awaiting review.
        </p>
      </div>
      <ScopeBanner scope={snapshot.scope} facilities={facilities} asOf={snapshot.asOf} />
      {/* key resets mock decisions when the facility changes */}
      <AppointmentWorkflow key={snapshot.scope} requests={snapshot.requests} facilities={facilities} />
    </div>
  );
}

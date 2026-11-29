import type { Metadata } from "next";
import { Suspense } from "react";
import { ExceptionHistoryList, ExceptionReport } from "@/components/driver/exception-report";
import { loadDriverBootstrap } from "@/lib/driver-data";

export const metadata: Metadata = { title: "Report exception · Driver · SetuHaul" };

type Props = { searchParams: Promise<{ shipment?: string | string[] }> };

// `searchParams` is request-time data, so it is read inside <Suspense>.
export default function DriverExceptionsPage({ searchParams }: Props) {
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Report an exception</h1>
        <p className="text-sm text-muted-foreground">Tell us what&apos;s going wrong so the delay can be managed early.</p>
      </div>
      <Suspense fallback={<div className="h-96 animate-pulse rounded-2xl bg-muted" aria-busy="true" aria-label="Loading form" />}>
        <ExceptionContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}

async function ExceptionContent({ searchParams }: Props) {
  const { shipment } = await searchParams;
  const data = await loadDriverBootstrap();
  const initial = Array.isArray(shipment) ? shipment[0] : (shipment ?? null);
  return (
    <>
      <ExceptionReport data={data} initialShipmentId={initial} />
      <ExceptionHistoryList data={data} />
    </>
  );
}

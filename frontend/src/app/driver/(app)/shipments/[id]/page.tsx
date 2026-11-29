import type { Metadata } from "next";
import { Suspense } from "react";
import { notFound } from "next/navigation";
import { DriverShipmentDetail } from "@/components/driver/shipment-detail-view";
import { loadDriverBootstrap } from "@/lib/driver-data";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return { title: `${decodeURIComponent(id)} · Driver · SetuHaul` };
}

// With cacheComponents enabled, reading `params` is request-time data and must sit inside <Suspense>.
export default function DriverShipmentPage({ params }: Props) {
  return (
    <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-muted" aria-busy="true" aria-label="Loading shipment" />}>
      <ShipmentContent params={params} />
    </Suspense>
  );
}

async function ShipmentContent({ params }: Props) {
  const { id } = await params;
  const shipmentId = decodeURIComponent(id);
  const data = await loadDriverBootstrap();
  if (!data.shipments.some((s) => s.id === shipmentId)) notFound();
  return <DriverShipmentDetail shipmentId={shipmentId} data={data} />;
}

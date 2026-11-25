import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { LiveShipmentDetail } from "@/components/operations/live-shipment-detail";
import { operationsService } from "@/services/operations";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { id } = await params;
  return { title: `${decodeURIComponent(id)} · Shipments · SetuHaul` };
}

// With cacheComponents enabled, reading `params` is request-time data and must sit
// inside <Suspense>. The page shell renders immediately; the detail streams in.
export default function ShipmentDetailPage({ params }: Props) {
  return (
    <Suspense fallback={<DetailSkeleton />}>
      <ShipmentDetailContent params={params} />
    </Suspense>
  );
}

function DetailSkeleton() {
  return (
    <div className="space-y-6" aria-busy="true" aria-label="Loading shipment">
      <BackLink />
      <div className="h-8 w-48 animate-pulse rounded bg-muted" />
      <div className="grid gap-6 xl:grid-cols-3">
        <div className="h-64 animate-pulse rounded-xl bg-muted xl:col-span-2" />
        <div className="h-64 animate-pulse rounded-xl bg-muted" />
      </div>
    </div>
  );
}

function BackLink() {
  return (
    <Link
      href="/operations/shipments"
      className="inline-flex items-center gap-1.5 rounded text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <ArrowLeft className="size-4" aria-hidden /> Back to shipments
    </Link>
  );
}

async function ShipmentDetailContent({ params }: Props) {
  const { id } = await params;
  const shipment = await operationsService.getShipmentDetail(decodeURIComponent(id));
  if (!shipment) notFound();

  return (
    <div className="space-y-6">
      <BackLink />
      <LiveShipmentDetail shipment={shipment} />
    </div>
  );
}

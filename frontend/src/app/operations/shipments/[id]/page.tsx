import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { StatusBadge } from "@/components/operations/badges";
import { EtaHistory } from "@/components/operations/eta-history";
import { MilestoneTimeline } from "@/components/operations/milestone-timeline";
import {
  ExceptionDetails,
  RelatedInformation,
  ShipmentOverview,
} from "@/components/operations/shipment-detail-panels";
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

      <div>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-mono text-2xl font-semibold tracking-tight">{shipment.id}</h1>
          <StatusBadge status={shipment.status} />
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          {shipment.origin} → {shipment.destination} · {shipment.carrier}
        </p>
        <p className="mt-3 rounded-lg border border-border bg-card px-4 py-3 text-sm">
          <span className="font-medium">Current operational status: </span>
          {shipment.operationalStatus}
        </p>
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <ShipmentOverview shipment={shipment} />
          <ExceptionDetails shipment={shipment} />
          <EtaHistory revisions={shipment.etaHistory} />
        </div>
        <div className="space-y-6">
          <MilestoneTimeline milestones={shipment.milestones} />
          <RelatedInformation shipment={shipment} />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">All details on this page are illustrative mock data.</p>
    </div>
  );
}

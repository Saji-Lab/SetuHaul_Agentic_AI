"use client";

import type { ShipmentDetail } from "@/types/operations";
import { useLiveShipmentDetail } from "@/lib/use-live-data";
import { StatusBadge } from "./badges";
import { EtaHistory } from "./eta-history";
import { MilestoneTimeline } from "./milestone-timeline";
import { ExceptionDetails, RelatedInformation, ShipmentOverview } from "./shipment-detail-panels";

/** The shipment detail body, with the shared status, ETA and driver progress applied to the server record. */
export function LiveShipmentDetail({ shipment: seed }: { shipment: ShipmentDetail }) {
  const shipment = useLiveShipmentDetail(seed);
  return (
    <>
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
    </>
  );
}

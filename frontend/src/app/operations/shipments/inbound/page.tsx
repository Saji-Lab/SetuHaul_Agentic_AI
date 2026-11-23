import type { Metadata } from "next";
import { InboundBoard } from "@/components/operations/inbound-board";
import { ShipmentsTabs } from "@/components/operations/shipments-tabs";
import { formatDateTime } from "@/lib/format";
import { operationsService } from "@/services/operations";

export const metadata: Metadata = { title: "Inbound Shipments · SetuHaul" };

export default async function InboundShipmentsPage() {
  const { asOf, items } = await operationsService.getInboundSnapshot();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Inbound shipments</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Sample data frozen at {formatDateTime(asOf)}. This is a mock snapshot, not a live operational
          feed, and it is not filtered by facility.
        </p>
      </div>
      <ShipmentsTabs active="inbound" />
      <InboundBoard items={items} />
    </div>
  );
}

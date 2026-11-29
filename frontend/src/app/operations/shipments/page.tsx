import type { Metadata } from "next";
import { ShipmentList } from "@/components/operations/shipment-list";
import { ShipmentsSummary } from "@/components/operations/shipments-summary";
import { ShipmentsTabs } from "@/components/operations/shipments-tabs";
import { operationsService } from "@/services/operations";

export const metadata: Metadata = { title: "Shipments · SetuHaul" };

export default async function ShipmentsPage() {
  const shipments = await operationsService.getShipments();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Shipments</h1>
        <ShipmentsSummary shipments={shipments} />
      </div>
      <ShipmentsTabs active="all" />
      <ShipmentList shipments={shipments} />
    </div>
  );
}

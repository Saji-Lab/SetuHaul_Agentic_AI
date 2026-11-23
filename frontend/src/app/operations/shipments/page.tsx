import type { Metadata } from "next";
import { ShipmentList } from "@/components/operations/shipment-list";
import { ShipmentsTabs } from "@/components/operations/shipments-tabs";
import { operationsService } from "@/services/operations";

export const metadata: Metadata = { title: "Shipments · SetuHaul" };

export default async function ShipmentsPage() {
  const shipments = await operationsService.getShipments();
  const delayed = shipments.filter((s) => s.status === "delayed").length;
  const withExceptions = shipments.filter((s) => s.exception).length;
  const active = shipments.filter((s) => s.status !== "delivered").length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Shipments</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {shipments.length} sample shipments: {active} active, {delayed} delayed, {withExceptions} with
          exceptions. Illustrative mock data, not live tracking, and not filtered by facility.
        </p>
      </div>
      <ShipmentsTabs active="all" />
      <ShipmentList shipments={shipments} />
    </div>
  );
}

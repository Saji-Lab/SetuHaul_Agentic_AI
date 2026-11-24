import type { Metadata } from "next";
import { CarrierShipments } from "@/components/carrier/carrier-shipments";
import { carrierService } from "@/services/carrier";

export const metadata: Metadata = { title: "Shipments · Carrier · SetuHaul" };

export default async function CarrierShipmentsPage() {
  const shipments = await carrierService.getShipments();
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Shipments</h1>
        <p className="mt-1 text-sm text-muted-foreground">Loads assigned to your drivers. Illustrative mock data.</p>
      </div>
      <CarrierShipments shipments={shipments} />
    </div>
  );
}

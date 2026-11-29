import type { Metadata } from "next";
import { DriverShipmentList } from "@/components/driver/shipment-list-view";
import { LiveOrDemoShipments } from "@/components/driver/live-or-demo";
import { loadDriverBootstrap } from "@/lib/driver-data";

export const metadata: Metadata = { title: "Shipments · Driver · SetuHaul" };

export default async function DriverShipmentsPage() {
  const data = await loadDriverBootstrap();
  return <LiveOrDemoShipments demo={<DriverShipmentList data={data} />} />;
}

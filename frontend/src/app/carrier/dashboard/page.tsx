import type { Metadata } from "next";
import { CarrierDashboard } from "@/components/carrier/carrier-dashboard";
import { carrierService } from "@/services/carrier";

export const metadata: Metadata = { title: "Dashboard · Carrier · SetuHaul" };

export default async function CarrierDashboardPage() {
  const data = await carrierService.getDashboard();
  return <CarrierDashboard data={data} />;
}

import type { Metadata } from "next";
import { CarrierDrivers } from "@/components/carrier/carrier-drivers";
import { carrierService } from "@/services/carrier";

export const metadata: Metadata = { title: "Drivers · Carrier · SetuHaul" };

export default async function CarrierDriversPage() {
  const drivers = await carrierService.getDrivers();
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Drivers</h1>
        <p className="mt-1 text-sm text-muted-foreground">Your drivers, vehicles and delivery performance. All identities are fictional.</p>
      </div>
      <CarrierDrivers drivers={drivers} />
    </div>
  );
}

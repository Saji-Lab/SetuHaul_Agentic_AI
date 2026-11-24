import { Suspense } from "react";
import { CarrierShell } from "@/components/carrier/carrier-shell";
import { carrierService } from "@/services/carrier";

export default async function CarrierLayout({ children }: { children: React.ReactNode }) {
  const carrier = await carrierService.getProfile();

  return (
    // usePathname() is runtime data on dynamic routes, so the shell sits in Suspense.
    <Suspense fallback={<div className="min-h-screen" aria-busy="true" />}>
      <CarrierShell carrier={carrier}>{children}</CarrierShell>
    </Suspense>
  );
}

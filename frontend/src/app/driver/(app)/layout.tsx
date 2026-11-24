import { Suspense } from "react";
import { DriverShell } from "@/components/driver/driver-shell";
import { driverService } from "@/services/driver";

export default async function DriverLayout({ children }: { children: React.ReactNode }) {
  const profile = await driverService.getProfile();

  return (
    // usePathname() is runtime data on dynamic routes, so the shell sits in Suspense.
    <Suspense fallback={<div className="min-h-screen bg-muted/40" aria-busy="true" />}>
      <DriverShell profile={profile}>{children}</DriverShell>
    </Suspense>
  );
}

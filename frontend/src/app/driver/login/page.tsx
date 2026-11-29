import type { Metadata } from "next";
import Link from "next/link";
import { DriverLoginForm } from "@/components/driver/login-form";
import { BrandLogo } from "@/components/shared/brand-logo";
import { driverService } from "@/services/driver";

export const metadata: Metadata = { title: "Driver sign-in · SetuHaul" };

export default async function DriverLoginPage() {
  const [profile, seed] = await Promise.all([driverService.getProfile(), driverService.getSeed()]);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-muted/40 px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <BrandLogo href="/driver/login" label="Driver" className="justify-center" />
        <DriverLoginForm demoDriverId={profile.id} demoDriverName={profile.name} baseNow={seed.now} />
        <p className="text-center text-sm text-muted-foreground">
          Other demo experiences:{" "}
          <Link href="/carrier/dashboard" className="font-medium text-foreground underline underline-offset-4">
            Carrier Portal
          </Link>
          {" · "}
          <Link href="/operations/dashboard" className="font-medium text-foreground underline underline-offset-4">
            Operations Control Tower
          </Link>
        </p>
      </div>
    </div>
  );
}

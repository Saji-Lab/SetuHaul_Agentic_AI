import type { Metadata } from "next";
import { DriverDashboard } from "@/components/driver/dashboard-view";
import { loadDriverBootstrap } from "@/lib/driver-data";
import { driverService } from "@/services/driver";

export const metadata: Metadata = { title: "Dashboard · Driver · SetuHaul" };

export default async function DriverDashboardPage() {
  const [profile, data] = await Promise.all([driverService.getProfile(), loadDriverBootstrap()]);
  return <DriverDashboard profile={profile} data={data} />;
}

import type { Metadata } from "next";
import { DriverChatSwitch } from "@/components/driver/driver-chat-switch";
import { loadDriverBootstrap } from "@/lib/driver-data";
import { driverService } from "@/services/driver";

export const metadata: Metadata = { title: "AI Assistant · Driver · SetuHaul" };

export default async function DriverChatPage() {
  const [profile, data] = await Promise.all([driverService.getProfile(), loadDriverBootstrap()]);
  return <DriverChatSwitch data={data} driverName={profile.name} />;
}

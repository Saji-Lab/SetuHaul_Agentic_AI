import type { Metadata } from "next";
import { DriverChat } from "@/components/driver/chat-view";
import { loadDriverBootstrap } from "@/lib/driver-data";
import { driverService } from "@/services/driver";

export const metadata: Metadata = { title: "AI Assistant · Driver · SetuHaul" };

export default async function DriverChatPage() {
  const [profile, data] = await Promise.all([driverService.getProfile(), loadDriverBootstrap()]);
  return <DriverChat data={data} driverName={profile.name} />;
}

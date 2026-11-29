"use client";

import { cognitoConfigured } from "@/lib/api/cognito-auth";
import type { DriverBootstrap } from "@/lib/driver-shipments";
import { DriverChat } from "./chat-view";
import { LiveDriverChat } from "./live-chat-view";

// Live backend chat when Cognito + API URL are configured; otherwise the existing simulated demo, unchanged.
export function DriverChatSwitch({ data, driverName }: { data: DriverBootstrap; driverName: string }) {
  if (cognitoConfigured()) return <LiveDriverChat />;
  return <DriverChat data={data} driverName={driverName} />;
}

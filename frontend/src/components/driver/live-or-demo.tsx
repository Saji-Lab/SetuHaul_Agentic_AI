"use client";

import { cognitoConfigured } from "@/lib/api/cognito-auth";
import { LiveShipmentList } from "./live-shipment-list";

// With live API configuration the driver sees backend shipments; otherwise the existing demo view, unchanged.
export function LiveOrDemoShipments({ demo }: { demo: React.ReactNode }) {
  return cognitoConfigured() ? <LiveShipmentList /> : <>{demo}</>;
}

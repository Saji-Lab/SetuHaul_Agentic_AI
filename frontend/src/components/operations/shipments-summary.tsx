"use client";

import type { ShipmentSummary } from "@/types/operations";
import { useLiveShipments } from "@/lib/use-live-data";

/** Summary sentence under the shipments heading; counts follow the shared shipment state. */
export function ShipmentsSummary({ shipments: seed }: { shipments: ShipmentSummary[] }) {
  const shipments = useLiveShipments(seed);
  const delayed = shipments.filter((s) => s.status === "delayed").length;
  const withExceptions = shipments.filter((s) => s.exception).length;
  const active = shipments.filter((s) => s.status !== "delivered").length;
  return (
    <p className="mt-1 text-sm text-muted-foreground">
      {shipments.length} sample shipments: {active} active, {delayed} delayed, {withExceptions} with
      exceptions. Illustrative mock data, not live tracking, and not filtered by facility.
    </p>
  );
}

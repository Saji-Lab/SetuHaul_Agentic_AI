"use client";

import { useMemo } from "react";
import { resolveShipments, type DriverBootstrap } from "@/lib/driver-shipments";
import { useDriverSession } from "@/lib/driver-session";
import type { DriverShipmentView } from "@/types/driver";

/** Server-provided assignments with this browser session's simulated changes applied. */
export function useDriverShipments(data: DriverBootstrap): DriverShipmentView[] {
  const session = useDriverSession();
  const { stages, stageTimes, etas, statuses, activity, exceptions } = session;
  return useMemo(
    () => resolveShipments(data, { stages, stageTimes, etas, statuses, activity, exceptions }),
    [data, stages, stageTimes, etas, statuses, activity, exceptions],
  );
}

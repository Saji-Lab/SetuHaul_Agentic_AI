import { formatDateTime } from "@/lib/format";

/**
 * What a delivered shipment shows where an open one shows its ETA.
 *
 * A delivered shipment has no pending ETA and is not "running late": it shows when it actually
 * arrived. The last estimate stays visible, labelled as history, so the earlier plan is not lost.
 */
export function DeliveredArrival({ deliveredAt, lastEta }: { deliveredAt: string | null | undefined; lastEta: string }) {
  return (
    <span className="inline-flex flex-col">
      <span className="whitespace-nowrap tabular-nums">{deliveredAt ? formatDateTime(deliveredAt) : "Time not recorded"}</span>
      <span className="text-xs font-normal text-muted-foreground">Last ETA before delivery: {formatDateTime(lastEta)}</span>
    </span>
  );
}

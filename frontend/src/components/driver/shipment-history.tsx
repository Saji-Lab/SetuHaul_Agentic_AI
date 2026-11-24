import Link from "next/link";
import { TriangleAlert } from "lucide-react";
import type { DriverShipmentView } from "@/types/driver";
import { EXCEPTION_CATEGORY_LABELS } from "@/types/driver";
import { formatDateTime, formatDuration } from "@/lib/format";
import { DriverCard, SimulatedTag, bigSecondaryClass } from "./driver-ui";

export function ExceptionHistory({ shipment }: { shipment: DriverShipmentView }) {
  return (
    <DriverCard
      title="Exception history"
      aside={
        <Link href={`/driver/exceptions?shipment=${shipment.id}`} className={`${bigSecondaryClass} min-h-10 px-3 text-sm`}>
          <TriangleAlert className="size-4" aria-hidden /> Report
        </Link>
      }
    >
      {shipment.exceptions.length === 0 ? (
        <p className="text-sm text-muted-foreground">No exceptions on this shipment.</p>
      ) : (
        <ul className="space-y-2">
          {shipment.exceptions.map((e) => (
            <li key={e.id} className="rounded-xl bg-muted px-3 py-2.5 text-sm">
              <p className="flex flex-wrap items-center gap-2">
                <span className="font-semibold">{EXCEPTION_CATEGORY_LABELS[e.category]}</span>
                <span className="font-mono text-xs text-muted-foreground">{e.id}</span>
                {e.simulated && <SimulatedTag />}
              </p>
              <p>{e.description}</p>
              <p className="text-muted-foreground">
                {formatDateTime(e.reportedAt)}
                {e.delayMinutes > 0 && ` · ${formatDuration(e.delayMinutes)} delay`}
                {e.location && ` · ${e.location}`}
              </p>
            </li>
          ))}
        </ul>
      )}
    </DriverCard>
  );
}

export function ActivityHistory({ shipment }: { shipment: DriverShipmentView }) {
  return (
    <DriverCard title="Shipment activity" description="Newest first. Entries marked Simulated were made in this session.">
      {shipment.activity.length === 0 ? (
        <p className="text-sm text-muted-foreground">No activity yet.</p>
      ) : (
        <ul className="divide-y divide-border">
          {shipment.activity.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm first:pt-0 last:pb-0">
              <span className="flex items-center gap-2">
                {a.message}
                {a.simulated && <SimulatedTag />}
              </span>
              <span className="text-muted-foreground">{formatDateTime(a.at)}</span>
            </li>
          ))}
        </ul>
      )}
    </DriverCard>
  );
}

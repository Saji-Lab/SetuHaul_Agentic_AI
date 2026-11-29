import Link from "next/link";
import { ArrowRight, CalendarClock, Clock, MapPin } from "lucide-react";
import type { DriverShipmentView } from "@/types/driver";
import { STAGE_META } from "@/types/driver";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { StatusBadge } from "@/components/operations/badges";
import { DeliveredArrival } from "@/components/delivered-arrival";
import { ExceptionFlag } from "./driver-ui";

/** Tappable summary of one assigned shipment. The whole card is the link. */
export function ShipmentCard({ shipment: s, highlight }: { shipment: DriverShipmentView; highlight?: boolean }) {
  const open = s.exceptions.find((e) => e.source !== "operations") ?? s.exceptions[0];
  const exceptionText = s.exception?.summary ?? open?.description;

  return (
    <Link
      href={`/driver/shipments/${s.id}`}
      className={cn(
        "group block rounded-2xl border-2 bg-card p-4 shadow-xs outline-none transition-colors hover:bg-muted/50 focus-visible:ring-3 focus-visible:ring-ring/60",
        highlight ? "border-primary/60" : "border-border",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-lg font-semibold">{s.id}</span>
        <StatusBadge status={s.status} />
      </div>
      <p className="mt-2 flex items-start gap-2 text-base font-medium">
        <MapPin className="mt-1 size-4 shrink-0 text-muted-foreground" aria-hidden />
        <span>
          {s.origin} <span aria-hidden>→</span>
          <span className="sr-only"> to </span> {s.destination}
        </span>
      </p>
      <dl className="mt-3 grid gap-x-4 gap-y-1.5 text-sm sm:grid-cols-2">
        <div className="flex items-center gap-2">
          <CalendarClock className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <dt className="text-muted-foreground">Pickup</dt>
          <dd className="font-medium">{formatDateTime(s.pickup.at)}</dd>
        </div>
        <div className="flex items-center gap-2">
          <CalendarClock className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <dt className="text-muted-foreground">Delivery</dt>
          <dd className="font-medium">{formatDateTime(s.delivery.at)}</dd>
        </div>
        <div className="flex items-center gap-2">
          <Clock className="size-4 shrink-0 text-muted-foreground" aria-hidden />
          <dt className="text-muted-foreground">{s.status === "delivered" ? "Delivered" : "ETA"}</dt>
          <dd className="font-semibold">
            {s.status === "delivered" ? <DeliveredArrival deliveredAt={s.stageTimes["delivery-completed"]} lastEta={s.eta} /> : formatDateTime(s.eta)}
          </dd>
        </div>
        <div className="flex items-center gap-2">
          <dt className="text-muted-foreground">Step</dt>
          <dd className="font-medium">{STAGE_META[s.stage].label}</dd>
        </div>
      </dl>
      <div className="mt-3 flex items-center justify-between gap-2">
        {exceptionText ? <ExceptionFlag summary={exceptionText} /> : <span className="text-sm text-muted-foreground">No exceptions</span>}
        <span className="inline-flex items-center gap-1 text-sm font-semibold text-primary">
          Open <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
        </span>
      </div>
    </Link>
  );
}

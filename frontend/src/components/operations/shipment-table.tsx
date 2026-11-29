import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import type { Shipment } from "@/types/operations";
import { formatDateTime } from "@/lib/format";
import { SeverityBadge, StatusBadge } from "./badges";

const headers = ["Shipment ID", "Origin", "Destination", "Carrier", "Current Status", "ETA", "Exception"];

export function ExceptionIndicator({ exception }: { exception: Shipment["exception"] }) {
  if (!exception) {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
        <CheckCircle2 className="size-4 text-emerald-600" aria-hidden /> None
      </span>
    );
  }
  return (
    <span className="inline-flex flex-col items-start gap-0.5">
      <SeverityBadge severity={exception.severity} />
      <span className="text-xs text-muted-foreground">{exception.summary}</span>
    </span>
  );
}

/** Presentational table — filtering is handled by the parent. */
export function ShipmentTable({ shipments }: { shipments: Shipment[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[860px] text-left text-sm">
        <thead>
          <tr className="border-b border-border bg-muted/60 text-xs uppercase tracking-wide text-muted-foreground">
            {headers.map((h) => (
              <th key={h} scope="col" className="px-5 py-2.5 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {shipments.map((s) => (
            <tr key={s.id} className="transition-colors hover:bg-muted/40">
              <th scope="row" className="px-5 py-3 text-left font-mono text-[13px] font-medium text-primary">
                <Link href={`/operations/shipments/${s.id}`} className="rounded outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50">
                  {s.id}
                </Link>
              </th>
              <td className="px-5 py-3">{s.origin}</td>
              <td className="px-5 py-3">{s.destination}</td>
              <td className="px-5 py-3 text-muted-foreground">{s.carrier}</td>
              <td className="px-5 py-3"><StatusBadge status={s.status} /></td>
              <td className="whitespace-nowrap px-5 py-3 tabular-nums">{formatDateTime(s.eta)}</td>
              <td className="px-5 py-3"><ExceptionIndicator exception={s.exception} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

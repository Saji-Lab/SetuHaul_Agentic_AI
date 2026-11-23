import Link from "next/link";
import type { ShipmentSummary } from "@/types/operations";
import { formatDateTime } from "@/lib/format";
import { StatusBadge } from "./badges";
import { EtaCell } from "./eta-cell";
import { ExceptionIndicator } from "./shipment-table";

const headers = [
  "Shipment ID",
  "Origin",
  "Destination",
  "Carrier",
  "Status",
  "Planned ETA",
  "Current ETA",
  "Actual ETA",
  "Exception",
];

const dash = <span className="text-muted-foreground">—</span>;

/** Presentational list table. Filtering and pagination belong to the parent. */
export function ShipmentListTable({ shipments }: { shipments: ShipmentSummary[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[1080px] text-left text-sm">
        <thead>
          <tr className="border-b border-border bg-muted/60 text-xs uppercase tracking-wide text-muted-foreground">
            {headers.map((h) => (
              <th key={h} scope="col" className="whitespace-nowrap px-5 py-2.5 font-medium">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {shipments.map((s) => (
            <tr key={s.id} className="transition-colors hover:bg-muted/40">
              <th scope="row" className="px-5 py-3 text-left font-mono text-[13px] font-medium">
                <Link
                  href={`/operations/shipments/${s.id}`}
                  className="rounded text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  {s.id}
                </Link>
              </th>
              <td className="px-5 py-3">{s.origin}</td>
              <td className="px-5 py-3">{s.destination}</td>
              <td className="px-5 py-3 text-muted-foreground">{s.carrier}</td>
              <td className="px-5 py-3"><StatusBadge status={s.status} /></td>
              <td className="whitespace-nowrap px-5 py-3 tabular-nums text-muted-foreground">
                {formatDateTime(s.plannedEta)}
              </td>
              <td className="px-5 py-3">
                {s.status === "delivered" ? dash : <EtaCell planned={s.plannedEta} eta={s.eta} />}
              </td>
              <td className="whitespace-nowrap px-5 py-3 tabular-nums">
                {s.actualEta ? formatDateTime(s.actualEta) : dash}
              </td>
              <td className="px-5 py-3"><ExceptionIndicator exception={s.exception} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

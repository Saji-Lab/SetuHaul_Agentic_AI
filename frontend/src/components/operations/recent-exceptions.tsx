import type { OperationalException } from "@/types/operations";
import { formatDateTime } from "@/lib/format";
import { SeverityBadge } from "./badges";
import { Panel } from "./panel";

export function RecentExceptions({
  exceptions,
  pendingCount,
}: {
  exceptions: OperationalException[];
  pendingCount: number;
}) {
  return (
    <Panel
      title="Recent Operational Exceptions"
      description={`Latest ${exceptions.length} of ${pendingCount} pending`}
    >
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-left text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/60 text-xs uppercase tracking-wide text-muted-foreground">
              {["Exception", "Shipment", "Type", "Severity", "Reported"].map((h) => (
                <th key={h} scope="col" className="px-5 py-2.5 font-medium">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {exceptions.map((e) => (
              <tr key={e.id} className="hover:bg-muted/40">
                <th scope="row" className="px-5 py-3 text-left font-mono text-[13px] font-medium">{e.id}</th>
                <td className="px-5 py-3 font-mono text-[13px] text-primary">{e.shipmentId}</td>
                <td className="px-5 py-3">{e.type}</td>
                <td className="px-5 py-3"><SeverityBadge severity={e.severity} /></td>
                <td className="whitespace-nowrap px-5 py-3 tabular-nums text-muted-foreground">
                  {formatDateTime(e.reportedAt)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

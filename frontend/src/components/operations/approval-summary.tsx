import type { ApprovalSummary as ApprovalSummaryData } from "@/types/operations";
import { ApprovalStatusBadge } from "./badges";
import { Panel } from "./panel";

export function ApprovalSummary({ summary }: { summary: ApprovalSummaryData }) {
  return (
    <Panel
      title="Pending Approval Summary"
      description="Read-only overview"
      aside={
        <div className="text-right leading-none">
          <span className="text-2xl font-semibold tabular-nums">{summary.pendingCount}</span>
          <span className="block pt-1 text-xs text-muted-foreground">pending</span>
        </div>
      }
    >
      <ul className="divide-y divide-border">
        {summary.items.map((a) => (
          <li key={a.id} className="flex items-center justify-between gap-3 px-5 py-3">
            <div className="min-w-0">
              <p className="truncate text-sm font-medium">{a.type}</p>
              <p className="text-xs text-muted-foreground">
                <span className="font-mono">{a.id}</span> ·{" "}
                <span className="font-mono text-primary">{a.shipmentId}</span>
              </p>
            </div>
            <ApprovalStatusBadge status={a.status} />
          </li>
        ))}
      </ul>
      <p className="mt-auto border-t border-border px-5 py-3 text-xs text-muted-foreground">
        Showing {summary.items.length} of {summary.pendingCount}. Approval actions are not available in this phase.
      </p>
    </Panel>
  );
}

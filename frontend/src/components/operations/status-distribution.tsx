import type { StatusCount } from "@/types/operations";
import { statusMeta } from "./badges";
import { Panel } from "./panel";

export function StatusDistribution({ counts }: { counts: StatusCount[] }) {
  const total = counts.reduce((sum, c) => sum + c.count, 0);

  return (
    <Panel
      title="Shipment Status Distribution"
      description="Delivered reflects the last 24 hours"
      aside={<span className="text-xs text-muted-foreground tabular-nums">{total} shipments</span>}
    >
      <div className="space-y-4 p-5">
        {/* Stacked summary bar */}
        <div
          className="flex h-2.5 overflow-hidden rounded-full bg-muted"
          role="img"
          aria-label={counts.map((c) => `${statusMeta[c.status].label} ${c.count}`).join(", ")}
        >
          {counts.map((c) => (
            <span
              key={c.status}
              className={statusMeta[c.status].bar}
              style={{ width: `${(c.count / total) * 100}%` }}
            />
          ))}
        </div>

        <ul className="space-y-3">
          {counts.map((c) => {
            const pct = (c.count / total) * 100;
            const m = statusMeta[c.status];
            return (
              <li key={c.status}>
                <div className="mb-1 flex items-center justify-between text-sm">
                  <span className="flex items-center gap-2">
                    <span className={`size-2 rounded-full ${m.dot}`} aria-hidden />
                    {m.label}
                  </span>
                  <span className="tabular-nums text-muted-foreground">
                    <span className="font-medium text-foreground">{c.count}</span> · {pct.toFixed(0)}%
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                  <div className={`h-full rounded-full ${m.bar}`} style={{ width: `${pct}%` }} />
                </div>
              </li>
            );
          })}
        </ul>
      </div>
    </Panel>
  );
}

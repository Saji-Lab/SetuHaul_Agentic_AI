import type { EtaRevision } from "@/types/operations";
import { diffMinutes, formatDateTime, formatDuration } from "@/lib/format";
import { Panel } from "./panel";

export function EtaHistory({ revisions }: { revisions: EtaRevision[] }) {
  return (
    <Panel title="ETA history" description="Oldest first. Illustrative mock revisions.">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[520px] text-left text-sm">
          <thead>
            <tr className="border-b border-border bg-muted/60 text-xs uppercase tracking-wide text-muted-foreground">
              {["Recorded", "ETA", "Change", "Reason"].map((h) => (
                <th key={h} scope="col" className="px-5 py-2.5 font-medium">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {revisions.map((r, i) => {
              const delta = i === 0 ? 0 : diffMinutes(revisions[i - 1].eta, r.eta);
              return (
                <tr key={r.recordedAt}>
                  <td className="whitespace-nowrap px-5 py-3 tabular-nums text-muted-foreground">{formatDateTime(r.recordedAt)}</td>
                  <td className="whitespace-nowrap px-5 py-3 tabular-nums">{formatDateTime(r.eta)}</td>
                  <td className="whitespace-nowrap px-5 py-3 text-xs">
                    {i === 0 ? (
                      <span className="text-muted-foreground">Initial</span>
                    ) : (
                      <span className={delta > 0 ? "text-amber-700" : "text-emerald-700"}>
                        {formatDuration(delta)} {delta > 0 ? "later" : "earlier"}
                      </span>
                    )}
                  </td>
                  <td className="px-5 py-3">{r.reason}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}

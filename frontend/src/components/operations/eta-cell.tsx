import { diffMinutes, formatDateTime, formatDuration } from "@/lib/format";
import { cn } from "@/lib/utils";

/** Current ETA with a "vs. plan" hint. Differences under 5 minutes are treated as on plan. */
export function EtaCell({ planned, eta }: { planned: string; eta: string }) {
  const delta = diffMinutes(planned, eta);
  const late = delta >= 5;
  const early = delta <= -5;
  return (
    <span className="inline-flex flex-col">
      <span className="whitespace-nowrap tabular-nums">{formatDateTime(eta)}</span>
      {(late || early) && (
        <span className={cn("text-xs", late ? "text-amber-700" : "text-emerald-700")}>
          {formatDuration(delta)} {late ? "later" : "earlier"} than plan
        </span>
      )}
    </span>
  );
}

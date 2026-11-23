import { Check } from "lucide-react";
import type { ShipmentMilestone } from "@/types/operations";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Panel } from "./panel";

const stateLabel = { completed: "Completed", current: "Current step", upcoming: "Upcoming" } as const;

export function MilestoneTimeline({ milestones }: { milestones: ShipmentMilestone[] }) {
  return (
    <Panel title="Shipment progress" description="Milestones are mock data, not live tracking events">
      <ol className="px-5 py-4">
        {milestones.map((m, i) => {
          const last = i === milestones.length - 1;
          return (
            <li key={m.id} className="relative flex gap-3 pb-5 last:pb-0" aria-current={m.state === "current" ? "step" : undefined}>
              {!last && (
                <span
                  aria-hidden
                  className={cn(
                    "absolute left-[11px] top-6 h-[calc(100%-1.5rem)] w-0.5",
                    m.state === "completed" ? "bg-primary" : "bg-border",
                  )}
                />
              )}
              <span
                aria-hidden
                className={cn(
                  "relative z-10 flex size-6 shrink-0 items-center justify-center rounded-full border-2",
                  m.state === "completed" && "border-primary bg-primary text-primary-foreground",
                  m.state === "current" && "border-primary bg-card",
                  m.state === "upcoming" && "border-border bg-card",
                )}
              >
                {m.state === "completed" && <Check className="size-3.5" />}
                {m.state === "current" && <span className="size-2 rounded-full bg-primary" />}
              </span>
              <div className="min-w-0 flex-1">
                <p className={cn("text-sm font-medium", m.state === "upcoming" && "text-muted-foreground")}>
                  {m.label}
                  <span className="sr-only"> — {stateLabel[m.state]}</span>
                </p>
                <p className="text-xs text-muted-foreground">
                  {m.at ? `${m.estimated ? "Expected " : ""}${formatDateTime(m.at)}` : "Time to be confirmed"}
                  {m.note ? ` · ${m.note}` : ""}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
    </Panel>
  );
}

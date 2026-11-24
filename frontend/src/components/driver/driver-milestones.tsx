"use client";

import { useState } from "react";
import { Check, CircleAlert } from "lucide-react";
import type { DriverShipmentView, MilestoneStage } from "@/types/driver";
import { MILESTONE_STAGES, STAGE_META } from "@/types/driver";
import { driverSession } from "@/lib/driver-session";
import { nextStage } from "@/lib/driver-shipments";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ConfirmDialog, DriverCard, SimulatedNotice, bigPrimaryClass } from "./driver-ui";

/** Shows the six milestones and lets the driver confirm only the next one. */
export function DriverMilestones({ shipment }: { shipment: DriverShipmentView }) {
  const [confirming, setConfirming] = useState<MilestoneStage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [flash, setFlash] = useState<string | null>(null);
  const currentIdx = MILESTONE_STAGES.indexOf(shipment.stage);
  const next = nextStage(shipment.stage);

  const confirm = () => {
    if (!confirming) return;
    const result = driverSession.advanceStage(shipment.id, shipment.stage, confirming);
    setError(result);
    setFlash(result ? null : `${STAGE_META[confirming].label} recorded (simulated).`);
    setConfirming(null);
  };

  return (
    <DriverCard title="Shipment progress" description="Confirm each step as it happens">
      <ol className="mb-4">
        {MILESTONE_STAGES.map((stage, i) => {
          const done = i <= currentIdx;
          const current = i === currentIdx;
          const at = shipment.stageTimes[stage];
          return (
            <li key={stage} className="relative flex gap-3 pb-5 last:pb-0" aria-current={current ? "step" : undefined}>
              {i < MILESTONE_STAGES.length - 1 && (
                <span aria-hidden className={cn("absolute left-[15px] top-8 h-[calc(100%-2rem)] w-0.5", i < currentIdx ? "bg-primary" : "bg-border")} />
              )}
              <span
                aria-hidden
                className={cn(
                  "relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full border-2",
                  done ? "border-primary bg-primary text-primary-foreground" : "border-border bg-card",
                  current && "ring-4 ring-primary/20",
                )}
              >
                {done ? <Check className="size-4" /> : <span className="text-xs font-semibold text-muted-foreground">{i + 1}</span>}
              </span>
              <div className="min-w-0 pt-0.5">
                <p className={cn("text-base font-semibold", !done && "text-muted-foreground")}>
                  {STAGE_META[stage].label}
                  <span className="sr-only"> — {current ? "current step" : done ? "completed" : "upcoming"}</span>
                </p>
                <p className="text-sm text-muted-foreground">{at ? formatDateTime(at) : "Not yet"}</p>
              </div>
            </li>
          );
        })}
      </ol>

      {flash && (
        <p role="status" className="mb-3 flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2.5 text-sm font-medium text-emerald-900">
          <Check className="size-4" aria-hidden /> {flash}
        </p>
      )}
      {error && (
        <p role="alert" className="mb-3 flex items-center gap-2 rounded-xl bg-red-50 px-3 py-2.5 text-sm font-medium text-red-900">
          <CircleAlert className="size-4" aria-hidden /> {error}
        </p>
      )}

      {next ? (
        <button type="button" onClick={() => setConfirming(next)} className={`${bigPrimaryClass} w-full`}>
          {STAGE_META[next].action}
        </button>
      ) : (
        <p className="rounded-xl bg-emerald-50 px-3 py-2.5 text-center text-base font-semibold text-emerald-900">All steps complete</p>
      )}
      <div className="mt-3">
        <SimulatedNotice>Updates are simulated. They show in this session only and are not sent to dispatch.</SimulatedNotice>
      </div>

      <ConfirmDialog
        open={confirming !== null}
        onOpenChange={(o) => !o && setConfirming(null)}
        title={confirming ? `${STAGE_META[confirming].label}?` : ""}
        description="Confirm this step for the shipment below. This is a simulated update: it is recorded in this browser session only and nothing is sent to dispatch."
        confirmLabel="Yes, confirm"
        onConfirm={confirm}
      >
        <p className="rounded-xl bg-muted px-3 py-2 text-sm">
          <span className="font-mono font-semibold">{shipment.id}</span> · {shipment.origin} to {shipment.destination}
        </p>
      </ConfirmDialog>
    </DriverCard>
  );
}

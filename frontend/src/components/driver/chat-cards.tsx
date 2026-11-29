"use client";

import Link from "next/link";
import { CheckCircle2, CircleAlert, Lightbulb } from "lucide-react";
import type { ChatCard, DriverShipmentView } from "@/types/driver";
import { EXCEPTION_CATEGORY_LABELS } from "@/types/driver";
import { formatDateTime, formatDuration } from "@/lib/format";
import { cn } from "@/lib/utils";
import { StatusBadge } from "@/components/operations/badges";
import { bigPrimaryClass, bigSecondaryClass } from "./driver-ui";

function Line({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-3 py-1.5 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-medium">{children}</dd>
    </div>
  );
}

export function ChatCardView({
  card,
  shipments,
  active,
  busy,
  onAnswer,
}: {
  card: ChatCard;
  shipments: DriverShipmentView[];
  /** True only for the most recent message, the only one whose buttons should work. */
  active: boolean;
  busy: boolean;
  onAnswer: (text: string) => void;
}) {
  if (card.kind === "delivery") {
    const s = shipments.find((x) => x.id === card.shipmentId);
    if (!s) return null;
    return (
      <div className="mt-2 rounded-xl border border-border bg-muted/50 p-3">
        <div className="flex items-center justify-between gap-2">
          <span className="font-mono font-semibold">{s.id}</span>
          <StatusBadge status={s.status} />
        </div>
        <p className="mt-1 text-sm">{s.origin} to {s.destination}</p>
        <p className="text-sm text-muted-foreground">ETA {formatDateTime(s.eta)} · Appointment {formatDateTime(s.delivery.at)}</p>
        <Link href={`/driver/shipments/${s.id}`} className="mt-2 inline-block text-sm font-semibold underline underline-offset-4">
          Open shipment details
        </Link>
      </div>
    );
  }

  if (card.kind === "result") {
    const Icon = card.ok ? CheckCircle2 : CircleAlert;
    return (
      <div className={cn("mt-2 rounded-xl border p-3", card.ok ? "border-emerald-200 bg-emerald-50 text-emerald-950" : "border-red-200 bg-red-50 text-red-950")}>
        <p className="flex items-center gap-2 font-semibold">
          <Icon className="size-5" aria-hidden /> {card.title}
        </p>
        <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-sm">
          {card.lines.map((l) => <li key={l}>{l}</li>)}
        </ul>
        {card.nextAction && (
          <p className="mt-2 flex gap-2 border-t border-emerald-200 pt-2 text-sm">
            <Lightbulb className="mt-0.5 size-4 shrink-0 text-amber-600" aria-hidden />
            <span><strong>Next:</strong> {card.nextAction}</span>
          </p>
        )}
        {card.shipmentId && (
          <Link href={`/driver/shipments/${card.shipmentId}`} className="mt-2 inline-block text-sm font-semibold underline underline-offset-4">
            View {card.shipmentId} and its activity
          </Link>
        )}
      </div>
    );
  }

  const p = card.proposal;
  const pending = card.state === "pending";
  return (
    <div className="mt-2 rounded-xl border-2 border-primary/30 bg-card p-3">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        Proposed action {!pending && `· ${card.state}`}
      </p>
      <dl className="mt-1 divide-y divide-border">
        <Line label="Shipment"><span className="font-mono">{p.shipmentId}</span></Line>
        <Line label="Type">{EXCEPTION_CATEGORY_LABELS[p.category]}</Line>
        {p.scenario !== "eta-update" && <Line label="Location">{p.location}</Line>}
        {p.delayMinutes > 0 && <Line label="Added delay">{formatDuration(p.delayMinutes)}</Line>}
        <Line label="ETA">
          {p.delayMinutes > 0 ? `${formatDateTime(p.currentEta)} → ${formatDateTime(p.revisedEta)}` : formatDateTime(p.currentEta)}
        </Line>
      </dl>
      <p className={cn("mt-2 rounded-lg px-2.5 py-2 text-sm", p.missesAppointment ? "bg-amber-50 text-amber-950" : "bg-muted")}>
        <strong>Impact:</strong> {p.impact}
      </p>
      <p className="mt-2 text-sm"><strong>Recommended:</strong> {p.recommendation}</p>
      {pending && active && (
        <div className="mt-3 grid gap-2 sm:grid-cols-2">
          <button type="button" disabled={busy} onClick={() => onAnswer("Confirm")} className={bigPrimaryClass}>Confirm action</button>
          <button type="button" disabled={busy} onClick={() => onAnswer("Cancel")} className={bigSecondaryClass}>Cancel</button>
        </div>
      )}
    </div>
  );
}

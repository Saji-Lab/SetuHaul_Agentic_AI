"use client";

import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import type { DriverShipmentView } from "@/types/driver";
import { driverSession, mockNow } from "@/lib/driver-session";
import { formatDateTime } from "@/lib/format";
import { DriverCard, FormField, SimulatedTag, bigInputClass, bigPrimaryClass, bigSecondaryClass } from "./driver-ui";

export const ETA_REASONS = ["Traffic", "Weather", "Vehicle issue", "Loading or unloading delay", "Arriving earlier than planned", "Other"] as const;

interface Errors {
  eta?: string;
  reason?: string;
}

interface Submitted {
  previous: string;
  next: string;
  reason: string;
}

const toInputValue = (iso: string) => iso.slice(0, 16);

export function EtaUpdateForm({ shipment }: { shipment: DriverShipmentView }) {
  const [eta, setEta] = useState(toInputValue(shipment.eta));
  const [reason, setReason] = useState("");
  const [comment, setComment] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [submitted, setSubmitted] = useState<Submitted | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const next: Errors = {};
    const value = eta ? `${eta}:00` : "";
    if (!eta) next.eta = "Choose the new arrival time.";
    else if (value === shipment.eta) next.eta = "That is the same as the current ETA. Pick a different time.";
    else if (value < mockNow()) next.eta = "The new ETA can't be in the past.";
    if (!reason) next.reason = "Choose a reason for the change.";
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    driverSession.updateEta(shipment.id, value, reason, comment.trim());
    setSubmitted({ previous: shipment.eta, next: value, reason });
    setComment("");
    setReason("");
  };

  return (
    <DriverCard
      title="Update ETA"
      description="Tell dispatch when you now expect to arrive"
      aside={<SimulatedTag />}
      id="update-eta"
      className="scroll-mt-20"
    >
      {submitted && (
        <div role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-emerald-900">
          <p className="flex items-center gap-2 font-semibold">
            <CheckCircle2 className="size-5" aria-hidden /> ETA updated (simulated)
          </p>
          <p className="mt-1 text-sm">
            {formatDateTime(submitted.previous)} → <strong>{formatDateTime(submitted.next)}</strong> · {submitted.reason}. It now appears in the shipment activity below.
          </p>
        </div>
      )}
      <form onSubmit={submit} noValidate className="space-y-4">
        <p className="text-base">
          Current ETA: <strong>{formatDateTime(shipment.eta)}</strong>
          <span className="text-muted-foreground"> · Planned {formatDateTime(shipment.plannedEta)}</span>
        </p>
        <FormField label="New estimated arrival" htmlFor={`eta-${shipment.id}`} error={errors.eta}>
          <input
            id={`eta-${shipment.id}`}
            type="datetime-local"
            value={eta}
            onChange={(e) => setEta(e.target.value)}
            aria-invalid={Boolean(errors.eta)}
            aria-describedby={errors.eta ? `eta-${shipment.id}-error` : undefined}
            className={bigInputClass}
          />
        </FormField>
        <FormField label="Reason for the change" htmlFor={`eta-reason-${shipment.id}`} error={errors.reason}>
          <select
            id={`eta-reason-${shipment.id}`}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            aria-invalid={Boolean(errors.reason)}
            aria-describedby={errors.reason ? `eta-reason-${shipment.id}-error` : undefined}
            className={bigInputClass}
          >
            <option value="">Choose a reason…</option>
            {ETA_REASONS.map((r) => (
              <option key={r} value={r}>{r}</option>
            ))}
          </select>
        </FormField>
        <FormField label="Comment (optional)" htmlFor={`eta-comment-${shipment.id}`}>
          <textarea
            id={`eta-comment-${shipment.id}`}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            rows={2}
            maxLength={240}
            className={`${bigInputClass} py-3`}
          />
        </FormField>
        <div className="flex flex-col gap-2 sm:flex-row">
          <button type="submit" className={bigPrimaryClass}>Submit new ETA</button>
          <button
            type="button"
            className={bigSecondaryClass}
            onClick={() => { setEta(toInputValue(shipment.eta)); setReason(""); setComment(""); setErrors({}); setSubmitted(null); }}
          >
            Reset
          </button>
        </div>
      </form>
    </DriverCard>
  );
}

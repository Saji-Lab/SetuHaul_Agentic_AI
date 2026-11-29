"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Bot, CheckCircle2, Lightbulb } from "lucide-react";
import type { DriverExceptionRecord, ExceptionCategory } from "@/types/driver";
import { EXCEPTION_CATEGORY_LABELS } from "@/types/driver";
import { driverSession, mockNow } from "@/lib/driver-session";
import { formatDateTime, formatDuration, shiftTimestamp } from "@/lib/format";
import type { DriverBootstrap } from "@/lib/driver-shipments";
import { cn } from "@/lib/utils";
import { DriverCard, FormField, SimulatedNotice, SimulatedTag, bigInputClass, bigPrimaryClass, bigSecondaryClass } from "./driver-ui";
import { useDriverShipments } from "./use-driver-shipments";

const NEXT_ACTION: Record<ExceptionCategory, string> = {
  "vehicle-breakdown": "Move to a safe spot, switch on hazard lights, and wait for roadside support. Ask the AI Assistant what the delay means for your appointment.",
  "traffic-delay": "Keep driving safely. If the revised ETA is past your dock appointment, ask the AI Assistant about the impact.",
  "weather-delay": "Drive to conditions or park somewhere safe. Check back when the road clears so the ETA can be revised.",
  "appointment-delay": "Head to the facility and ask the gate for the next free dock slot. The AI Assistant can walk you through what to ask for.",
  "vehicle-app-issue": "Restart the app or use your carrier's backup process. The AI Assistant can still log the issue.",
  other: "Add any detail that helps dispatch understand. The AI Assistant can suggest the next step.",
};

const DELAY_OPTIONS = [
  { value: 0, label: "No delay" },
  { value: 15, label: "15 minutes" },
  { value: 30, label: "30 minutes" },
  { value: 60, label: "1 hour" },
  { value: 120, label: "2 hours" },
  { value: 240, label: "4 hours" },
  { value: 480, label: "8 hours or more" },
];

interface Errors {
  shipmentId?: string;
  category?: string;
  description?: string;
  location?: string;
  revisedEta?: string;
}

const categories = Object.entries(EXCEPTION_CATEGORY_LABELS) as [ExceptionCategory, string][];

export function ExceptionReport({ data, initialShipmentId }: { data: DriverBootstrap; initialShipmentId: string | null }) {
  const shipments = useDriverShipments(data);
  const open = useMemo(() => shipments.filter((s) => s.isActive), [shipments]);
  const defaultId = open.find((s) => s.id === initialShipmentId)?.id ?? open[0]?.id ?? "";

  const [shipmentId, setShipmentId] = useState(defaultId);
  const [category, setCategory] = useState<ExceptionCategory | "">("");
  const [description, setDescription] = useState("");
  const [location, setLocation] = useState("");
  const [delay, setDelay] = useState(0);
  const [revisedEta, setRevisedEta] = useState("");
  const [notes, setNotes] = useState("");
  const [errors, setErrors] = useState<Errors>({});
  const [created, setCreated] = useState<DriverExceptionRecord | null>(null);

  const selected = shipments.find((s) => s.id === shipmentId);
  const suggestedEta = selected && delay > 0 ? shiftTimestamp(selected.eta, delay).slice(0, 16) : "";

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const next: Errors = {};
    if (!selected) next.shipmentId = "Choose the shipment this affects.";
    if (!category) next.category = "Choose what happened.";
    if (!description.trim()) next.description = "Describe the problem in a sentence.";
    if (!location.trim()) next.location = "Enter where the truck is (type it; the app does not use GPS).";
    const eta = revisedEta || suggestedEta;
    if (delay > 0 && eta && `${eta}:00` < mockNow()) next.revisedEta = "The revised ETA can't be in the past.";
    setErrors(next);
    if (Object.keys(next).length > 0 || !selected || !category) return;

    const record = driverSession.reportException(
      {
        shipmentId: selected.id,
        category,
        description: description.trim(),
        location: location.trim(),
        delayMinutes: delay,
        revisedEta: delay > 0 && eta ? `${eta}:00` : null,
        notes: notes.trim(),
      },
      "form",
    );
    setCreated(record);
  };

  const reset = () => {
    setCategory("");
    setDescription("");
    setLocation("");
    setDelay(0);
    setRevisedEta("");
    setNotes("");
    setErrors({});
    setCreated(null);
  };

  if (created) {
    return <Confirmation record={created} onAnother={reset} />;
  }

  if (open.length === 0) {
    return (
      <DriverCard>
        <p className="text-base">You have no open shipments to report an exception on.</p>
      </DriverCard>
    );
  }

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <DriverCard title="What happened?">
        <FormField label="Shipment" htmlFor="exc-shipment" error={errors.shipmentId}>
          <select
            id="exc-shipment"
            value={shipmentId}
            onChange={(e) => setShipmentId(e.target.value)}
            aria-invalid={Boolean(errors.shipmentId)}
            className={bigInputClass}
          >
            {open.map((s) => (
              <option key={s.id} value={s.id}>
                {s.id} · {s.origin.split(",")[0]} to {s.destination.split(",")[0]}
              </option>
            ))}
          </select>
        </FormField>

        <fieldset className="mt-5" aria-describedby={errors.category ? "exc-category-error" : undefined}>
          <legend className="mb-2 text-base font-semibold">Category</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            {categories.map(([value, label]) => (
              <label
                key={value}
                className={cn(
                  "flex min-h-12 cursor-pointer items-center gap-3 rounded-xl border-2 px-4 text-base font-medium has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/60",
                  category === value ? "border-primary bg-accent" : "border-border bg-card hover:bg-muted/60",
                )}
              >
                <input
                  type="radio"
                  name="category"
                  value={value}
                  checked={category === value}
                  onChange={() => setCategory(value)}
                  className="size-5 accent-primary"
                />
                {label}
              </label>
            ))}
          </div>
          {errors.category && (
            <p id="exc-category-error" role="alert" className="mt-1.5 text-sm font-medium text-destructive">{errors.category}</p>
          )}
        </fieldset>

        <div className="mt-5">
          <FormField label="Describe the problem" htmlFor="exc-description" error={errors.description}>
            <textarea
              id="exc-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              maxLength={300}
              aria-invalid={Boolean(errors.description)}
              aria-describedby={errors.description ? "exc-description-error" : undefined}
              className={`${bigInputClass} py-3`}
            />
          </FormField>
        </div>
      </DriverCard>

      <DriverCard title="Where and how long?">
        <div className="space-y-5">
          <FormField
            label="Current location"
            htmlFor="exc-location"
            hint="Type it in, for example “I-80 near Toledo, OH”. This is demo data. The app never reads your device location."
            error={errors.location}
          >
            <input
              id="exc-location"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              aria-invalid={Boolean(errors.location)}
              aria-describedby={errors.location ? "exc-location-error exc-location-hint" : "exc-location-hint"}
              className={bigInputClass}
            />
          </FormField>
          <FormField label="Estimated delay" htmlFor="exc-delay">
            <select id="exc-delay" value={delay} onChange={(e) => setDelay(Number(e.target.value))} className={bigInputClass}>
              {DELAY_OPTIONS.map((o) => (
                <option key={o.value} value={o.value}>{o.label}</option>
              ))}
            </select>
          </FormField>
          {delay > 0 && selected && (
            <FormField
              label="Revised ETA"
              htmlFor="exc-eta"
              hint={`Current ETA is ${formatDateTime(selected.eta)}. We suggest the time below; change it if you know better.`}
              error={errors.revisedEta}
            >
              <input
                id="exc-eta"
                type="datetime-local"
                value={revisedEta || suggestedEta}
                onChange={(e) => setRevisedEta(e.target.value)}
                aria-invalid={Boolean(errors.revisedEta)}
                className={bigInputClass}
              />
            </FormField>
          )}
          <FormField label="Notes (optional)" htmlFor="exc-notes">
            <textarea id="exc-notes" value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={300} className={`${bigInputClass} py-3`} />
          </FormField>
        </div>
      </DriverCard>

      <SimulatedNotice>Reports are simulated. They appear in this session&apos;s activity and as a simulated exception in Operations. Nothing is sent to a real dispatcher.</SimulatedNotice>
      <button type="submit" className={`${bigPrimaryClass} w-full`}>Submit exception report</button>
    </form>
  );
}

function Confirmation({ record, onAnother }: { record: DriverExceptionRecord; onAnother: () => void }) {
  return (
    <div className="space-y-5" role="status">
      <DriverCard className="border-emerald-300 bg-emerald-50/60">
        <h2 className="flex items-center gap-2 text-xl font-semibold text-emerald-900">
          <CheckCircle2 className="size-6" aria-hidden /> Exception reported (simulated)
        </h2>
        <dl className="mt-3 space-y-1.5 text-base">
          <div><dt className="inline text-muted-foreground">Record: </dt><dd className="inline font-mono font-semibold">{record.id}</dd></div>
          <div>
            <dt className="inline text-muted-foreground">Shipment: </dt>
            <dd className="inline">
              <Link href={`/driver/shipments/${record.shipmentId}`} className="font-mono font-semibold underline underline-offset-4">{record.shipmentId}</Link>
            </dd>
          </div>
          {record.operationsExceptionId && (
            <div><dt className="inline text-muted-foreground">Operations exception: </dt><dd className="inline font-mono font-semibold">{record.operationsExceptionId}</dd></div>
          )}
          <div><dt className="inline text-muted-foreground">Type: </dt><dd className="inline">{EXCEPTION_CATEGORY_LABELS[record.category]}</dd></div>
          <div><dt className="inline text-muted-foreground">Location: </dt><dd className="inline">{record.location}</dd></div>
          {record.delayMinutes > 0 && (
            <div><dt className="inline text-muted-foreground">Delay: </dt><dd className="inline">{formatDuration(record.delayMinutes)}{record.revisedEta && `, revised ETA ${formatDateTime(record.revisedEta)}`}</dd></div>
          )}
        </dl>
        <p className="mt-3 text-sm text-muted-foreground">It was added to the shipment activity history and logged as a simulated exception in Operations for this session.</p>
      </DriverCard>

      <DriverCard title="Suggested next step">
        <p className="flex gap-2 text-base">
          <Lightbulb className="mt-0.5 size-5 shrink-0 text-amber-600" aria-hidden /> {NEXT_ACTION[record.category]}
        </p>
        <Link href="/driver/chat" className={`${bigPrimaryClass} mt-4 w-full`}>
          <Bot className="size-5" aria-hidden /> Continue in Driver AI Chat
        </Link>
      </DriverCard>

      <div className="grid gap-3 sm:grid-cols-2">
        <Link href={`/driver/shipments/${record.shipmentId}`} className={bigSecondaryClass}>View shipment</Link>
        <button type="button" onClick={onAnother} className={bigSecondaryClass}>Report another exception</button>
      </div>
    </div>
  );
}

export function ExceptionHistoryList({ data }: { data: DriverBootstrap }) {
  const shipments = useDriverShipments(data);
  const all = shipments.flatMap((s) => s.exceptions).sort((a, b) => b.reportedAt.localeCompare(a.reportedAt));

  return (
    <DriverCard title="Exception history" description="Across all your shipments">
      {all.length === 0 ? (
        <p className="text-sm text-muted-foreground">No exceptions recorded.</p>
      ) : (
        <ul className="divide-y divide-border">
          {all.map((e) => (
            <li key={e.id} className="py-3 first:pt-0 last:pb-0">
              <p className="flex flex-wrap items-center gap-2 text-base">
                <Link href={`/driver/shipments/${e.shipmentId}`} className="font-mono font-semibold underline underline-offset-4">{e.shipmentId}</Link>
                <span>{EXCEPTION_CATEGORY_LABELS[e.category]}</span>
                {e.simulated && <SimulatedTag />}
              </p>
              <p className="text-sm">{e.description}</p>
              <p className="text-sm text-muted-foreground">
                {e.id} · {formatDateTime(e.reportedAt)}
                {e.delayMinutes > 0 && ` · ${formatDuration(e.delayMinutes)} delay`}
              </p>
            </li>
          ))}
        </ul>
      )}
    </DriverCard>
  );
}

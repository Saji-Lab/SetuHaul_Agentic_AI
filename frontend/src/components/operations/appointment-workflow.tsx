"use client";

import { useMemo, useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { CalendarX, Check, FlaskConical, Search, X } from "lucide-react";
import type { AppointmentRequest, AppointmentSlot, AppointmentStatus, Facility } from "@/types/operations";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";
import { EmptyState } from "./empty-state";
import {
  AppointmentStatusBadge,
  ShipmentLink,
  StatTile,
  appointmentStatusMeta,
  controlClass,
  dockTypeLabel,
  primaryButtonClass,
  secondaryButtonClass,
  thClass,
} from "./facility-shared";
import { Panel } from "./panel";

const statuses = Object.keys(appointmentStatusMeta) as AppointmentStatus[];

const formatSlot = (s: AppointmentSlot) => `${formatDateTime(`${s.date}T${s.start}:00`)}–${s.end}`;
const sameSlot = (a: AppointmentSlot, b: AppointmentSlot) =>
  a.date === b.date && a.start === b.start && a.end === b.end;

/** Shifts a same-day slot by whole hours (clamped to the day). */
function shiftSlot(s: AppointmentSlot, hours: number): AppointmentSlot {
  const fmt = (t: string) => `${String(Math.min(23, Math.max(0, Number(t.slice(0, 2)) + hours))).padStart(2, "0")}${t.slice(2)}`;
  return { date: s.date, start: fmt(s.start), end: fmt(s.end) };
}

function matches(r: AppointmentRequest, q: string) {
  if (!q) return true;
  return [r.id, r.shipmentId, r.carrier].some((v) => v.toLowerCase().includes(q));
}

interface Banner {
  tone: "success" | "info";
  text: string;
}

/**
 * Client Component. Approve/reject decisions are held in React state only. Nothing is sent
 * to a carrier or backend, and a page reload restores the original mock requests.
 */
export function AppointmentWorkflow({
  requests,
  facilities,
}: {
  requests: AppointmentRequest[];
  facilities: Facility[];
}) {
  const [items, setItems] = useState(requests);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<AppointmentStatus | "all">("all");
  const [reviewId, setReviewId] = useState<string | null>(null);
  const [slotChoice, setSlotChoice] = useState("0");
  const [reason, setReason] = useState("");
  const [banner, setBanner] = useState<Banner | null>(null);

  const facilityName = (id: string) => facilities.find((f) => f.id === id)?.code ?? id;
  const q = query.trim().toLowerCase();
  const filtered = useMemo(
    () => items.filter((r) => (status === "all" || r.status === status) && matches(r, q)),
    [items, status, q],
  );
  const reviewing = items.find((r) => r.id === reviewId) ?? null;
  const count = (s: AppointmentStatus) => items.filter((r) => r.status === s).length;
  const rescheduled = items.filter(
    (r) => r.status === "approved" && r.confirmedSlot && !sameSlot(r.requestedSlot, r.confirmedSlot),
  ).length;

  const isFiltered = q !== "" || status !== "all";
  const clear = () => {
    setQuery("");
    setStatus("all");
  };

  const open = (r: AppointmentRequest) => {
    setReviewId(r.id);
    setSlotChoice("0");
    setReason("");
  };

  const options = (r: AppointmentRequest) => [
    { value: "0", slot: r.requestedSlot, label: "Requested slot" },
    { value: "1", slot: shiftSlot(r.requestedSlot, 1), label: "1 hour later" },
    { value: "-1", slot: shiftSlot(r.requestedSlot, -1), label: "1 hour earlier" },
  ];

  const approve = (r: AppointmentRequest) => {
    const slot = options(r).find((o) => o.value === slotChoice)?.slot ?? r.requestedSlot;
    setItems((all) => all.map((x) => (x.id === r.id ? { ...x, status: "approved", confirmedSlot: slot, note: undefined } : x)));
    setReviewId(null);
    setBanner({
      tone: "success",
      text: `Illustrative only: ${r.id} marked approved for ${formatSlot(slot)}. No carrier was notified and no booking was made.`,
    });
  };
  const reject = (r: AppointmentRequest) => {
    setItems((all) =>
      all.map((x) =>
        x.id === r.id ? { ...x, status: "rejected", confirmedSlot: null, note: reason.trim() ? `Rejected: ${reason.trim()}` : "Rejected" } : x,
      ),
    );
    setReviewId(null);
    setBanner({
      tone: "info",
      text: `Illustrative only: ${r.id} marked rejected. No carrier was notified.`,
    });
  };

  return (
    <div className="space-y-6">
      <div role="note" className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
        <FlaskConical className="mt-0.5 size-4 shrink-0" aria-hidden />
        <p>
          <span className="font-medium">Mock workflow.</span> Decisions here change only this page&apos;s in-memory state
          and are lost on reload. Nothing is booked, confirmed with a carrier or sent to a backend.
        </p>
      </div>

      <div role="status" aria-live="polite">
        {banner && (
          <div
            className={cn(
              "flex items-start justify-between gap-3 rounded-lg border px-4 py-2.5 text-sm",
              banner.tone === "success" ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-border bg-card",
            )}
          >
            <p>{banner.text}</p>
            <button type="button" onClick={() => setBanner(null)} aria-label="Dismiss message" className="-m-1 rounded p-2 hover:bg-black/5 sm:p-1">
              <X className="size-4" aria-hidden />
            </button>
          </div>
        )}
      </div>

      <section aria-label="Appointment summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="Pending review" value={count("pending")} tone={count("pending") ? "warn" : "good"} />
        <StatTile label="Approved" value={count("approved")} tone="good" hint={rescheduled ? `${rescheduled} at a different slot` : undefined} />
        <StatTile label="Rejected" value={count("rejected")} />
        <StatTile label="Total requests" value={items.length} hint="Mock records" />
      </section>

      <div className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 shadow-xs lg:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" aria-hidden />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search request ID, shipment ID or carrier"
            aria-label="Search appointment requests by request ID, shipment ID or carrier"
            className={`${controlClass} w-full pl-9 placeholder:text-muted-foreground`}
          />
        </div>
        <select
          value={status}
          onChange={(e) => setStatus(e.target.value as AppointmentStatus | "all")}
          aria-label="Filter by request status"
          className={`${controlClass} lg:w-48`}
        >
          <option value="all">All statuses</option>
          {statuses.map((s) => (
            <option key={s} value={s}>{appointmentStatusMeta[s].label}</option>
          ))}
        </select>
        <button type="button" onClick={clear} disabled={!isFiltered} className={secondaryButtonClass}>
          <X className="size-4" aria-hidden /> Clear filters
        </button>
      </div>

      <Panel
        title="Appointment requests"
        description="Requested versus confirmed slot, with mock review actions"
        aside={
          <span className="text-xs text-muted-foreground" aria-live="polite">
            {filtered.length} of {items.length} requests
          </span>
        }
      >
        {filtered.length > 0 ? (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1040px] text-left text-sm">
              <thead>
                <tr className="border-b border-border bg-muted/60 text-xs uppercase tracking-wide text-muted-foreground">
                  <th scope="col" className={thClass}>Request</th>
                  <th scope="col" className={thClass}>Shipment</th>
                  <th scope="col" className={thClass}>Facility</th>
                  <th scope="col" className={thClass}>Carrier</th>
                  <th scope="col" className={thClass}>Requested slot</th>
                  <th scope="col" className={thClass}>Confirmed slot</th>
                  <th scope="col" className={thClass}>Dock pref.</th>
                  <th scope="col" className={thClass}>Status</th>
                  <th scope="col" className={thClass}><span className="sr-only">Actions</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filtered.map((r) => {
                  const moved = r.confirmedSlot && !sameSlot(r.requestedSlot, r.confirmedSlot);
                  return (
                    <tr key={r.id} className="align-top transition-colors hover:bg-muted/40">
                      <th scope="row" className="px-4 py-3 text-left font-mono text-[13px] font-medium">{r.id}</th>
                      <td className="px-4 py-3"><ShipmentLink id={r.shipmentId} /></td>
                      <td className="px-4 py-3 font-mono text-xs text-muted-foreground">
                        {facilityName(r.facilityId)}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">{r.carrier}</td>
                      <td className="whitespace-nowrap px-4 py-3 tabular-nums">{formatSlot(r.requestedSlot)}</td>
                      <td className="px-4 py-3">
                        {r.confirmedSlot ? (
                          <span className="flex flex-col">
                            <span className="whitespace-nowrap tabular-nums">{formatSlot(r.confirmedSlot)}</span>
                            {moved && <span className="text-xs font-medium text-amber-700">Differs from request</span>}
                          </span>
                        ) : (
                          <span className="text-muted-foreground">{r.status === "pending" ? "Not yet confirmed" : "n/a"}</span>
                        )}
                      </td>
                      <td className="px-4 py-3">{r.dockPreference ? dockTypeLabel[r.dockPreference] : <span className="text-muted-foreground">None</span>}</td>
                      <td className="px-4 py-3">
                        <span className="flex flex-col items-start gap-1">
                          <AppointmentStatusBadge status={r.status} />
                          {r.note && <span className="max-w-48 text-xs text-muted-foreground">{r.note}</span>}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <button type="button" onClick={() => open(r)} className={secondaryButtonClass}>
                          {r.status === "pending" ? "Review" : "View"}
                          <span className="sr-only"> {r.id}</span>
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            icon={CalendarX}
            title="No appointment requests match"
            description="Try a different ID or carrier, or clear the status filter."
            action={
              <button type="button" onClick={clear} className={`${secondaryButtonClass} mt-4`}>
                <X className="size-4" aria-hidden /> Clear filters
              </button>
            }
          />
        )}
      </Panel>

      <Dialog.Root open={reviewing !== null} onOpenChange={(o) => !o && setReviewId(null)}>
        <Dialog.Portal>
          <Dialog.Backdrop className="fixed inset-0 z-50 bg-slate-900/40" />
          <Dialog.Popup className="fixed inset-x-3 top-[5vh] z-50 mx-auto max-h-[90vh] max-w-lg overflow-y-auto rounded-xl border border-border bg-popover p-5 shadow-xl outline-none sm:inset-x-4">
            {reviewing && (
              <>
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <Dialog.Title className="text-lg font-semibold">
                      {reviewing.status === "pending" ? "Review" : "Details for"} {reviewing.id}
                    </Dialog.Title>
                    <Dialog.Description className="text-sm text-muted-foreground">
                      Mock workflow: your decision stays on this page only.
                    </Dialog.Description>
                  </div>
                  <Dialog.Close aria-label="Close" className="-m-1 rounded-md p-2 text-muted-foreground hover:bg-muted">
                    <X className="size-5" aria-hidden />
                  </Dialog.Close>
                </div>

                <dl className="mt-4 grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 text-sm">
                  <dt className="text-muted-foreground">Shipment</dt>
                  <dd><ShipmentLink id={reviewing.shipmentId} /></dd>
                  <dt className="text-muted-foreground">Facility</dt>
                  <dd>{facilities.find((f) => f.id === reviewing.facilityId)?.name}</dd>
                  <dt className="text-muted-foreground">Carrier</dt>
                  <dd>{reviewing.carrier}</dd>
                  <dt className="text-muted-foreground">Requested slot</dt>
                  <dd>{formatSlot(reviewing.requestedSlot)}</dd>
                  <dt className="text-muted-foreground">Dock preference</dt>
                  <dd>{reviewing.dockPreference ? dockTypeLabel[reviewing.dockPreference] : "None"}</dd>
                  <dt className="text-muted-foreground">Submitted</dt>
                  <dd>{formatDateTime(reviewing.submittedAt)}</dd>
                  <dt className="text-muted-foreground">Status</dt>
                  <dd><AppointmentStatusBadge status={reviewing.status} /></dd>
                  {reviewing.confirmedSlot && (
                    <>
                      <dt className="text-muted-foreground">Confirmed slot</dt>
                      <dd>{formatSlot(reviewing.confirmedSlot)}</dd>
                    </>
                  )}
                  {reviewing.note && (
                    <>
                      <dt className="text-muted-foreground">Note</dt>
                      <dd>{reviewing.note}</dd>
                    </>
                  )}
                </dl>

                {reviewing.status === "pending" && (
                  <div className="mt-5 space-y-4 border-t border-border pt-4">
                    <div>
                      <label htmlFor="slot-choice" className="mb-1.5 block text-sm font-medium">Slot to confirm if approving</label>
                      <select
                        id="slot-choice"
                        value={slotChoice}
                        onChange={(e) => setSlotChoice(e.target.value)}
                        className={`${controlClass} w-full`}
                      >
                        {options(reviewing).map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}: {formatSlot(o.slot)}
                          </option>
                        ))}
                      </select>
                      <p className="mt-1 text-xs text-muted-foreground">Alternative slots are illustrative; dock availability is not checked.</p>
                    </div>
                    <div>
                      <label htmlFor="reject-reason" className="mb-1.5 block text-sm font-medium">Reason if rejecting (optional)</label>
                      <input
                        id="reject-reason"
                        type="text"
                        value={reason}
                        onChange={(e) => setReason(e.target.value)}
                        maxLength={120}
                        className={`${controlClass} w-full`}
                        placeholder="e.g. no dock capacity in requested window"
                      />
                    </div>
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <button type="button" onClick={() => approve(reviewing)} className={`${primaryButtonClass} sm:flex-1`}>
                        <Check className="size-4" aria-hidden /> Approve (mock)
                      </button>
                      <button type="button" onClick={() => reject(reviewing)} className={`${secondaryButtonClass} sm:flex-1`}>
                        <X className="size-4" aria-hidden /> Reject (mock)
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}

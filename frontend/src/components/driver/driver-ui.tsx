"use client";

import Link from "next/link";
import { Dialog } from "@base-ui/react/dialog";
import { AlertTriangle, FlaskConical } from "lucide-react";
import type { Availability } from "@/types/driver";
import { cn } from "@/lib/utils";

// Large-target controls shared by the driver screens (48px+ tall for gloved or moving use).
export const bigPrimaryClass =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-base font-semibold text-primary-foreground outline-none transition-colors hover:bg-primary/90 focus-visible:ring-3 focus-visible:ring-ring/60 disabled:pointer-events-none disabled:opacity-50";
export const bigSecondaryClass =
  "inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border-2 border-border bg-card px-5 text-base font-semibold text-foreground outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/60 disabled:pointer-events-none disabled:opacity-50";
export const bigInputClass =
  "min-h-12 w-full rounded-xl border-2 border-input bg-background px-4 text-base outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40 aria-invalid:border-destructive";

export function FormField({
  label,
  htmlFor,
  hint,
  error,
  children,
}: {
  label: string;
  htmlFor: string;
  hint?: string;
  error?: string | null;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <label htmlFor={htmlFor} className="block text-base font-semibold">
        {label}
      </label>
      {hint && <p id={`${htmlFor}-hint`} className="text-sm text-muted-foreground">{hint}</p>}
      {children}
      {error && (
        <p id={`${htmlFor}-error`} role="alert" className="flex items-center gap-1.5 text-sm font-medium text-destructive">
          <AlertTriangle className="size-4 shrink-0" aria-hidden /> {error}
        </p>
      )}
    </div>
  );
}

export function DriverCard({
  title,
  description,
  aside,
  className,
  id,
  children,
}: {
  id?: string;
  title?: string;
  description?: string;
  aside?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className={cn("rounded-2xl border border-border bg-card p-4 shadow-xs sm:p-5", className)}>
      {(title || aside) && (
        <header className="mb-3 flex items-start justify-between gap-3">
          <div>
            {title && <h2 className="text-lg font-semibold">{title}</h2>}
            {description && <p className="text-sm text-muted-foreground">{description}</p>}
          </div>
          {aside}
        </header>
      )}
      {children}
    </section>
  );
}

/** Reminder that nothing on a driver screen reaches a real system. */
export function SimulatedNotice({ children }: { children: React.ReactNode }) {
  return (
    <p className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 text-sm text-amber-900">
      <FlaskConical className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>{children}</span>
    </p>
  );
}

export function SimulatedTag() {
  return (
    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-amber-900">
      Simulated
    </span>
  );
}

const availabilityMeta: Record<Availability, { label: string; badge: string; dot: string }> = {
  "on-route": { label: "On route", badge: "bg-blue-50 text-blue-900 ring-blue-200", dot: "bg-blue-500" },
  available: { label: "Available", badge: "bg-emerald-50 text-emerald-900 ring-emerald-200", dot: "bg-emerald-500" },
  "on-break": { label: "On break", badge: "bg-amber-50 text-amber-900 ring-amber-200", dot: "bg-amber-500" },
  "off-duty": { label: "Off duty", badge: "bg-slate-100 text-slate-800 ring-slate-300", dot: "bg-slate-400" },
};

export function AvailabilityBadge({ availability }: { availability: Availability }) {
  const m = availabilityMeta[availability];
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ring-1 ring-inset", m.badge)}>
      <span className={cn("size-1.5 rounded-full", m.dot)} aria-hidden />
      {m.label}
    </span>
  );
}

export function ExceptionFlag({ summary }: { summary: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-900 ring-1 ring-inset ring-red-200">
      <AlertTriangle className="size-3" aria-hidden /> {summary}
    </span>
  );
}

export function BackLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-flex min-h-10 items-center gap-1.5 rounded-lg text-sm font-semibold text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      {children}
    </Link>
  );
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  onConfirm,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel: string;
  onConfirm: () => void;
  children?: React.ReactNode;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-50 bg-slate-900/50" />
        <Dialog.Popup className="fixed inset-x-3 bottom-3 z-50 mx-auto max-w-md rounded-2xl border border-border bg-popover p-5 shadow-xl outline-none sm:bottom-auto sm:top-[15vh]">
          <Dialog.Title className="text-xl font-semibold">{title}</Dialog.Title>
          <Dialog.Description className="mt-1 text-base text-muted-foreground">{description}</Dialog.Description>
          {children && <div className="mt-3">{children}</div>}
          <div className="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Dialog.Close className={bigSecondaryClass}>Cancel</Dialog.Close>
            <button type="button" onClick={onConfirm} className={bigPrimaryClass}>
              {confirmLabel}
            </button>
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

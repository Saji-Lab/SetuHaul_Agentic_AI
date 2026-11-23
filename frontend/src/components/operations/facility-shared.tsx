import Link from "next/link";
import { Info } from "lucide-react";
import type {
  AppointmentStatus,
  DockStatus,
  DockType,
  Facility,
  FacilityScope,
  VehicleStatus,
} from "@/types/operations";
import { formatDateTime } from "@/lib/format";
import { cn } from "@/lib/utils";

const badgeBase =
  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium ring-1 ring-inset whitespace-nowrap";

export const dockStatusMeta: Record<DockStatus, { label: string; badge: string; dot: string; tile: string }> = {
  available: { label: "Available", badge: "bg-emerald-50 text-emerald-800 ring-emerald-200", dot: "bg-emerald-500", tile: "border-emerald-300 bg-emerald-50 text-emerald-800" },
  occupied: { label: "Occupied", badge: "bg-blue-50 text-blue-800 ring-blue-200", dot: "bg-blue-500", tile: "border-blue-300 bg-blue-50 text-blue-800" },
  reserved: { label: "Reserved", badge: "bg-violet-50 text-violet-800 ring-violet-200", dot: "bg-violet-500", tile: "border-violet-300 bg-violet-50 text-violet-800" },
  maintenance: { label: "Maintenance", badge: "bg-slate-100 text-slate-700 ring-slate-300", dot: "bg-slate-400", tile: "border-slate-300 bg-slate-100 text-slate-600" },
};

export function DockStatusBadge({ status }: { status: DockStatus }) {
  const m = dockStatusMeta[status];
  return (
    <span className={cn(badgeBase, m.badge)}>
      <span className={cn("size-1.5 rounded-full", m.dot)} />
      {m.label}
    </span>
  );
}

export const dockTypeLabel: Record<DockType, string> = {
  inbound: "Inbound",
  outbound: "Outbound",
  "cross-dock": "Cross-dock",
};

const vehicleStatusMeta: Record<VehicleStatus, { label: string; badge: string }> = {
  available: { label: "Available", badge: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
  assigned: { label: "Assigned", badge: "bg-blue-50 text-blue-800 ring-blue-200" },
  maintenance: { label: "Maintenance", badge: "bg-slate-100 text-slate-700 ring-slate-300" },
};

export function VehicleStatusBadge({ status, label }: { status: VehicleStatus; label?: string }) {
  const m = vehicleStatusMeta[status];
  return <span className={cn(badgeBase, m.badge)}>{label ?? m.label}</span>;
}

export const appointmentStatusMeta: Record<AppointmentStatus, { label: string; badge: string }> = {
  pending: { label: "Pending review", badge: "bg-amber-50 text-amber-800 ring-amber-200" },
  approved: { label: "Approved", badge: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
  rejected: { label: "Rejected", badge: "bg-red-50 text-red-800 ring-red-200" },
};

export function AppointmentStatusBadge({ status }: { status: AppointmentStatus }) {
  const m = appointmentStatusMeta[status];
  return <span className={cn(badgeBase, m.badge)}>{m.label}</span>;
}

/** Utilisation bar. Thresholds: 85%+ red, 70%+ amber, otherwise teal. */
export function UtilizationBar({ pct, label }: { pct: number; label?: string }) {
  const tone = pct >= 85 ? "bg-red-500" : pct >= 70 ? "bg-amber-500" : "bg-teal-500";
  return (
    <div
      role="progressbar"
      aria-valuenow={pct}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label ?? "Utilization"}
      className="h-2 w-full overflow-hidden rounded-full bg-muted"
    >
      <div className={cn("h-full rounded-full", tone)} style={{ width: `${pct}%` }} />
    </div>
  );
}

/** Compact metric tile for facility screens. */
export function StatTile({
  label,
  value,
  hint,
  tone = "default",
}: {
  label: string;
  value: string | number;
  hint?: string;
  tone?: "default" | "good" | "warn" | "bad";
}) {
  const bar = { default: "bg-blue-500", good: "bg-teal-500", warn: "bg-amber-500", bad: "bg-red-500" }[tone];
  return (
    <div className="relative overflow-hidden rounded-xl border border-border bg-card p-4 shadow-xs">
      <span className={cn("absolute inset-x-0 top-0 h-0.5", bar)} aria-hidden />
      <p className="text-sm font-medium text-muted-foreground">{label}</p>
      <p className="mt-2 text-2xl font-semibold tabular-nums tracking-tight">{value}</p>
      {hint && <p className="mt-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}

/**
 * States which data the page is showing: one facility, or the aggregate of all of them,
 * and that it is a frozen mock snapshot rather than a live feed.
 */
export function ScopeBanner({
  scope,
  facilities,
  asOf,
  extra,
}: {
  scope: FacilityScope;
  facilities: Facility[];
  asOf: string;
  extra?: string;
}) {
  const facility = facilities.find((f) => f.id === scope && f.id !== "all");
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border border-border bg-card px-4 py-2.5 text-sm">
      <span
        className={cn(
          "inline-flex items-center rounded px-2 py-0.5 text-xs font-semibold uppercase tracking-wide",
          facility ? "bg-accent text-sidebar-primary" : "bg-muted text-muted-foreground",
        )}
      >
        {facility ? "Facility-specific" : "Aggregate"}
      </span>
      <span className="font-medium">
        {facility ? `${facility.name} (${facility.code})` : "All facilities combined"}
      </span>
      {!facility && (
        <span className="text-muted-foreground">Use the facility selector in the header to narrow this view.</span>
      )}
      <span className="inline-flex items-center gap-1.5 text-muted-foreground sm:ml-auto">
        <Info className="size-3.5 shrink-0" aria-hidden />
        Mock snapshot frozen at {formatDateTime(asOf)}, not live data.
        {extra ? ` ${extra}` : ""}
      </span>
    </div>
  );
}

export function ShipmentLink({ id }: { id: string }) {
  return (
    <Link
      href={`/operations/shipments/${id}`}
      className="rounded font-mono text-[13px] font-medium text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      {id}
    </Link>
  );
}

export function PageSkeleton({ label }: { label: string }) {
  return (
    <div className="space-y-6" aria-busy="true" aria-label={label}>
      <div className="h-8 w-56 animate-pulse rounded bg-muted" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <div key={i} className="h-24 animate-pulse rounded-xl bg-muted" />
        ))}
      </div>
      <div className="h-72 animate-pulse rounded-xl bg-muted" />
    </div>
  );
}

/** Shared control styling, matching the shipment list filters. */
export const controlClass =
  "h-10 rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 sm:h-9";
export const secondaryButtonClass =
  "inline-flex h-10 items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3 text-sm font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 sm:h-9";
export const primaryButtonClass =
  "inline-flex h-10 items-center justify-center gap-1.5 rounded-lg bg-primary px-3 text-sm font-medium text-primary-foreground outline-none hover:bg-primary/85 focus-visible:ring-3 focus-visible:ring-ring/50 disabled:pointer-events-none disabled:opacity-50 sm:h-9";
export const thClass = "whitespace-nowrap px-4 py-2.5 font-medium";

"use client";

import Link from "next/link";
import { Bot, ChevronRight, Clock, ListChecks, Truck, TriangleAlert, type LucideIcon } from "lucide-react";
import type { DriverProfile, DriverShipmentView } from "@/types/driver";
import { MILESTONE_STAGES, STAGE_META } from "@/types/driver";
import { formatDateTime, formatDuration } from "@/lib/format";
import { findActiveShipment, isDelayed, isToday, pendingActions, type DriverBootstrap } from "@/lib/driver-shipments";
import { useDomainState } from "@/lib/demo-store";
import { cn } from "@/lib/utils";
import { AvailabilityBadge, DriverCard } from "./driver-ui";
import { ShipmentCard } from "./shipment-card";
import { useDriverShipments } from "./use-driver-shipments";

function Stat({ label, value, detail }: { label: string; value: string; detail?: string }) {
  return (
    <div className="rounded-2xl border border-border bg-card p-4">
      <p className="text-sm font-medium text-muted-foreground">{label}</p>
      <p className="mt-1 text-3xl font-semibold tabular-nums">{value}</p>
      {detail && <p className="text-sm text-muted-foreground">{detail}</p>}
    </div>
  );
}

function QuickAction({ href, icon: Icon, label, detail, tone }: { href: string; icon: LucideIcon; label: string; detail: string; tone: string }) {
  return (
    <Link
      href={href}
      className="flex min-h-20 items-center gap-3 rounded-2xl border-2 border-border bg-card p-4 outline-none transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/60"
    >
      <span className={cn("flex size-12 shrink-0 items-center justify-center rounded-xl", tone)}>
        <Icon className="size-6" aria-hidden />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-base font-semibold">{label}</span>
        <span className="block text-sm text-muted-foreground">{detail}</span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-muted-foreground" aria-hidden />
    </Link>
  );
}

interface Appointment {
  key: string;
  kind: "Pickup" | "Delivery";
  shipment: DriverShipmentView;
  at: string;
  facility: string;
}

function upcomingAppointments(shipments: DriverShipmentView[]): Appointment[] {
  const pickupDone = MILESTONE_STAGES.indexOf("pickup-completed");
  return shipments
    .filter((s) => s.isActive)
    .flatMap((s) => {
      const items: Appointment[] = [{ key: `${s.id}-d`, kind: "Delivery", shipment: s, at: s.delivery.at, facility: s.delivery.facility }];
      if (MILESTONE_STAGES.indexOf(s.stage) < pickupDone) {
        items.push({ key: `${s.id}-p`, kind: "Pickup", shipment: s, at: s.pickup.at, facility: s.pickup.facility });
      }
      return items;
    })
    .sort((a, b) => a.at.localeCompare(b.at));
}

export function DriverDashboard({ profile, data }: { profile: DriverProfile; data: DriverBootstrap }) {
  const shipments = useDriverShipments(data);
  const domain = useDomainState();
  const now = data.seed.now;
  const active = findActiveShipment(shipments);
  const delayed = shipments.filter(isDelayed);
  const actions = pendingActions(shipments, (s) => STAGE_META[s].action);
  const appointments = upcomingAppointments(shipments);
  const pickupsToday = shipments.filter((s) => isToday(s.pickup.at, now));
  const deliveriesToday = shipments.filter((s) => isToday(s.delivery.at, now));
  const doneIdx = MILESTONE_STAGES.indexOf("pickup-completed");

  return (
    <div className="space-y-5">
      <DriverCard>
        <div className="flex items-center gap-4">
          <span className="flex size-14 shrink-0 items-center justify-center rounded-full bg-primary text-xl font-semibold text-primary-foreground" aria-hidden>
            {profile.initials}
          </span>
          <div className="min-w-0 flex-1">
            <h1 className="text-2xl font-semibold tracking-tight">Hi, {profile.name.split(" ")[0]}</h1>
            <p className="text-sm text-muted-foreground">
              {profile.id} · {profile.carrier} · Truck {profile.vehicleId}
            </p>
          </div>
          <AvailabilityBadge availability={domain.drivers[profile.id]?.availability ?? profile.availability} />
        </div>
        <p className="mt-3 border-t border-border pt-3 text-sm text-muted-foreground">
          Driving time left today: <span className="font-semibold text-foreground">{profile.hoursRemaining} hours</span>. Demo identity and mock data.
        </p>
      </DriverCard>

      <section aria-labelledby="quick-actions" className="space-y-3">
        <h2 id="quick-actions" className="text-lg font-semibold">Quick actions</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <QuickAction href="/driver/shipments" icon={ListChecks} label="View assigned shipments" detail={`${shipments.length} assigned`} tone="bg-blue-50 text-blue-700" />
          <QuickAction
            href={active ? `/driver/shipments/${active.id}#update-eta` : "/driver/shipments"}
            icon={Clock}
            label="Update ETA"
            detail={active ? `For ${active.id}` : "No open shipment"}
            tone="bg-teal-50 text-teal-700"
          />
          <QuickAction href="/driver/exceptions" icon={TriangleAlert} label="Report an exception" detail="Breakdown, traffic, weather…" tone="bg-amber-50 text-amber-700" />
          <QuickAction href="/driver/chat" icon={Bot} label="Open Driver AI Chat" detail="Simulated assistant" tone="bg-violet-50 text-violet-700" />
        </div>
      </section>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Assigned" value={String(shipments.length)} detail={`${shipments.filter((s) => s.isActive).length} open`} />
        <Stat label="Pickups today" value={String(pickupsToday.length)} detail={`${pickupsToday.filter((s) => MILESTONE_STAGES.indexOf(s.stage) >= doneIdx).length} completed`} />
        <Stat label="Deliveries today" value={String(deliveriesToday.length)} detail={`${deliveriesToday.filter((s) => !s.isActive).length} completed`} />
        <Stat label="Delayed" value={String(delayed.length)} detail={delayed.length ? "Needs attention" : "All on time"} />
      </div>

      <section aria-labelledby="active-shipment" className="space-y-3">
        <h2 id="active-shipment" className="text-lg font-semibold">Active shipment</h2>
        {active ? (
          <ShipmentCard shipment={active} highlight />
        ) : (
          <DriverCard>
            <p className="text-base">You have no open shipments. Nice work today.</p>
          </DriverCard>
        )}
      </section>

      <div className="grid gap-5 md:grid-cols-2">
        <DriverCard title="Pending actions" description="Things waiting on you">
          {actions.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nothing pending right now.</p>
          ) : (
            <ul className="space-y-2">
              {actions.map((a) => (
                <li key={a.id}>
                  <Link href={a.href} className="flex min-h-12 items-center justify-between gap-2 rounded-xl bg-muted px-3 py-2 text-sm font-medium outline-none hover:bg-muted/70 focus-visible:ring-3 focus-visible:ring-ring/60">
                    <span>{a.label}</span>
                    <ChevronRight className="size-4 shrink-0" aria-hidden />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </DriverCard>

        <DriverCard title="Upcoming appointments" description="Next pickups and deliveries">
          {appointments.length === 0 ? (
            <p className="text-sm text-muted-foreground">No upcoming appointments.</p>
          ) : (
            <ul className="divide-y divide-border">
              {appointments.map((a) => (
                <li key={a.key} className="py-2.5 first:pt-0 last:pb-0">
                  <Link href={`/driver/shipments/${a.shipment.id}`} className="block rounded-lg text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/60">
                    <span className="font-semibold">{a.kind}</span> · {formatDateTime(a.at)}
                    <span className="block text-muted-foreground">
                      {a.facility} · <span className="font-mono">{a.shipment.id}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </DriverCard>
      </div>

      <DriverCard title="Delayed shipments" description="Running behind the planned arrival">
        {delayed.length === 0 ? (
          <p className="text-sm text-muted-foreground">No delayed shipments.</p>
        ) : (
          <ul className="space-y-2">
            {delayed.map((s) => (
              <li key={s.id}>
                <Link href={`/driver/shipments/${s.id}`} className="flex min-h-12 items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-3 py-2 outline-none focus-visible:ring-3 focus-visible:ring-ring/60">
                  <span>
                    <span className="font-mono font-semibold">{s.id}</span>
                    <span className="block text-sm text-amber-900">
                      ETA {formatDateTime(s.eta)} · {formatDuration(Math.abs(s.minutesPastAppointment))} {s.minutesPastAppointment > 0 ? "after" : "before"} appointment
                    </span>
                  </span>
                  <Truck className="size-5 shrink-0 text-amber-700" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </DriverCard>
    </div>
  );
}

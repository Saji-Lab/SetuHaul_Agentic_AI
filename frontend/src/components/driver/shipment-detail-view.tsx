"use client";

import Link from "next/link";
import { ArrowLeft, Bot, Package, TriangleAlert, Truck } from "lucide-react";
import type { DriverShipmentBase } from "@/types/driver";
import { formatDateTime, formatDuration } from "@/lib/format";
import type { DriverBootstrap } from "@/lib/driver-shipments";
import { StatusBadge } from "@/components/operations/badges";
import { DeliveredArrival } from "@/components/delivered-arrival";
import { BackLink, DriverCard, bigPrimaryClass, bigSecondaryClass } from "./driver-ui";
import { DriverMilestones } from "./driver-milestones";
import { EtaUpdateForm } from "./eta-update-form";
import { ActivityHistory, ExceptionHistory } from "./shipment-history";
import { useDriverShipments } from "./use-driver-shipments";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:justify-between sm:gap-4">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="text-base font-medium sm:text-right">{children}</dd>
    </div>
  );
}

export function DriverShipmentDetail({ shipmentId, data }: { shipmentId: DriverShipmentBase["id"]; data: DriverBootstrap }) {
  const shipment = useDriverShipments(data).find((s) => s.id === shipmentId);
  if (!shipment) return null;

  const slip = shipment.minutesPastAppointment;
  const appointmentNote =
    slip > shipment.delivery.graceMinutes
      ? `${formatDuration(slip)} after the appointment`
      : slip > 0
        ? `${formatDuration(slip)} after the appointment, inside the ${shipment.delivery.graceMinutes}-minute grace window`
        : "Meets the appointment";

  return (
    <div className="space-y-5">
      <BackLink href="/driver/shipments">
        <ArrowLeft className="size-4" aria-hidden /> All shipments
      </BackLink>

      <div>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-mono text-2xl font-semibold tracking-tight">{shipment.id}</h1>
          <StatusBadge status={shipment.status} />
        </div>
        <p className="mt-1 text-base text-muted-foreground">
          {shipment.origin} to {shipment.destination}
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <Link href={`/driver/exceptions?shipment=${shipment.id}`} className={bigSecondaryClass}>
          <TriangleAlert className="size-5" aria-hidden /> Report an exception
        </Link>
        <Link href="/driver/chat" className={bigPrimaryClass}>
          <Bot className="size-5" aria-hidden /> Ask AI Assistant
        </Link>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-2">
        <div className="space-y-5">
          <DriverCard title="Pickup and delivery">
            <dl className="divide-y divide-border">
              <Row label="Pickup">
                {shipment.pickup.facility}, {shipment.pickup.door}
                <span className="block text-sm font-normal text-muted-foreground">Appointment {formatDateTime(shipment.pickup.at)}</span>
              </Row>
              <Row label="Delivery">
                {shipment.delivery.facility}, {shipment.delivery.door}
                <span className="block text-sm font-normal text-muted-foreground">Appointment {formatDateTime(shipment.delivery.at)}</span>
              </Row>
              <Row label="Planned ETA">{formatDateTime(shipment.plannedEta)}</Row>
              {shipment.status === "delivered" ? (
                <Row label="Delivered">
                  <DeliveredArrival deliveredAt={shipment.stageTimes["delivery-completed"]} lastEta={shipment.eta} />
                </Row>
              ) : (
                <Row label="Current ETA">
                  {formatDateTime(shipment.eta)}
                  <span className="block text-sm font-normal text-muted-foreground">{appointmentNote}</span>
                </Row>
              )}
            </dl>
          </DriverCard>

          <DriverCard title="Vehicle and cargo">
            <dl className="divide-y divide-border">
              <Row label="Vehicle">
                <span className="inline-flex items-center gap-1.5">
                  <Truck className="size-4" aria-hidden /> {shipment.vehicle.id} · {shipment.vehicle.type}
                </span>
              </Row>
              <Row label="Cargo">
                <span className="inline-flex items-center gap-1.5">
                  <Package className="size-4" aria-hidden /> {shipment.cargo.description}
                </span>
              </Row>
              <Row label="Load">
                {shipment.cargo.pallets} pallets · {shipment.cargo.weightLb.toLocaleString("en-US")} lb
              </Row>
              <Row label="Handling">{shipment.cargo.handling}</Row>
            </dl>
          </DriverCard>
          <ExceptionHistory shipment={shipment} />
        </div>

        <div className="space-y-5">
          <DriverMilestones shipment={shipment} />
          {shipment.isActive && <EtaUpdateForm shipment={shipment} />}
          <ActivityHistory shipment={shipment} />
        </div>
      </div>
    </div>
  );
}

import type { Metadata } from "next";
import { ApprovalSummary } from "@/components/operations/approval-summary";
import { KpiCard } from "@/components/operations/kpi-card";
import { RecentExceptions } from "@/components/operations/recent-exceptions";
import { ShipmentMonitor } from "@/components/operations/shipment-monitor";
import { StatusDistribution } from "@/components/operations/status-distribution";
import { operationsService } from "@/services/operations";

export const metadata: Metadata = { title: "Operations Overview · SetuHaul" };

export default async function DashboardPage() {
  const data = await operationsService.getDashboardSnapshot();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Operations Control Tower</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Network-wide snapshot of shipments, exceptions and approvals. All figures are illustrative
          mock data and are not filtered by facility.
        </p>
      </div>

      <section aria-label="Key metrics" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {data.kpis.map((k) => (
          <KpiCard key={k.id} kpi={k} />
        ))}
      </section>

      <div className="grid gap-6 lg:grid-cols-3">
        <StatusDistribution counts={data.statusDistribution} />
        <div className="lg:col-span-2">
          <RecentExceptions exceptions={data.exceptions} pendingCount={data.pendingExceptionCount} />
        </div>
      </div>

      <div className="grid items-start gap-6 xl:grid-cols-3">
        <div className="xl:col-span-2">
          <ShipmentMonitor shipments={data.shipments} />
        </div>
        <ApprovalSummary summary={data.approvals} />
      </div>
    </div>
  );
}

import { Truck } from "lucide-react";
import type { FleetEfficiency } from "@/types/analytics";
import { EmptyState } from "@/components/operations/empty-state";
import { Panel } from "@/components/operations/panel";
import { StatTile } from "@/components/operations/facility-shared";
import { ChartCard } from "./analytics-shared";
import { LineChart } from "./charts";

export function FleetSection({ fleet, periodLabel }: { fleet: FleetEfficiency; periodLabel: string }) {
  if (fleet.total === 0) {
    return (
      <Panel title="Fleet efficiency">
        <EmptyState icon={Truck} title="No vehicles in scope" description="No fleet vehicles match this facility and carrier combination." />
      </Panel>
    );
  }
  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile label="Available vehicles" value={fleet.available} hint={`of ${fleet.total} in scope`} tone="good" />
        <StatTile label="Assigned vehicles" value={fleet.assigned} hint={fleet.maintenance > 0 ? `${fleet.maintenance} in maintenance` : "None in maintenance"} />
        <StatTile
          label="Avg capacity utilization"
          value={fleet.avgCapacityUtilization === null ? "—" : `${fleet.avgCapacityUtilization}%`}
          hint="Across assigned vehicles"
          tone={fleet.avgCapacityUtilization !== null && fleet.avgCapacityUtilization >= 85 ? "warn" : "default"}
        />
        <StatTile label="Fleet in scope" value={fleet.total} hint="Current snapshot from fleet scheduling" />
      </div>
      <ChartCard
        title="Fleet utilization trend"
        description={`Average capacity utilization of the fleet over ${periodLabel}. History is mock data anchored to today's figure.`}
        table={{ columns: ["Period", "Utilization"], rows: fleet.trend.map((p) => [p.rangeLabel, p.utilization === null ? "No data" : `${p.utilization}%`]) }}
      >
        <LineChart
          unit="percent"
          yMin={0}
          yMax={100}
          label="Line chart of average fleet capacity utilization over the selected period"
          categories={fleet.trend.map((p) => ({ label: p.label, title: p.rangeLabel }))}
          series={[{ id: "util", name: "Capacity utilization", tone: "blue", values: fleet.trend.map((p) => p.utilization) }]}
        />
      </ChartCard>
    </div>
  );
}

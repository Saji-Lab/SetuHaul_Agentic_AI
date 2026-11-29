import { CircleDollarSign } from "lucide-react";
import type { AnalyticsSnapshot } from "@/types/analytics";
import { EmptyState } from "@/components/operations/empty-state";
import { Panel } from "@/components/operations/panel";
import { StatTile } from "@/components/operations/facility-shared";
import { ChartCard, SimulatedBadge } from "./analytics-shared";
import { HBarChart, LineChart } from "./charts";
import { formatValue } from "./chart-utils";

export function CostSection({ snapshot }: { snapshot: AnalyticsSnapshot }) {
  const { cost, trend, filters, previousPeriodLabel } = snapshot;
  if (cost.avgCostPerShipment === null) {
    return (
      <Panel title="Cost intelligence" aside={<SimulatedBadge>Illustrative</SimulatedBadge>}>
        <EmptyState icon={CircleDollarSign} title="No cost data" description="No shipments match this combination of filters." />
      </Panel>
    );
  }
  const change = cost.changePct;
  const tone = change === null || Math.abs(change) < 0.5 ? "default" : change < 0 ? "good" : "warn";
  const costMax = Math.max(...cost.byCarrier.map((r) => r.avgCost), ...cost.byFacility.map((r) => r.avgCost));

  return (
    <div className="space-y-4">
      <div className="grid gap-4 sm:grid-cols-2">
        <StatTile label="Avg cost per shipment (illustrative)" value={formatValue("currency", cost.avgCostPerShipment)} hint="Mock USD, not SetuHaul financial records" />
        <StatTile
          label="Change vs previous period"
          value={change === null ? "—" : `${change > 0 ? "+" : change < 0 ? "−" : ""}${Math.abs(change).toFixed(1)}%`}
          hint={`Previous (${previousPeriodLabel}): ${formatValue("currency", cost.previousAvgCost)}. Lower cost is better.`}
          tone={tone}
        />
      </div>

      <div className="grid gap-6 xl:grid-cols-3">
        <ChartCard
          className="xl:col-span-3"
          title="Average cost per shipment over time"
          description="Illustrative mock USD."
          aside={<SimulatedBadge>Illustrative</SimulatedBadge>}
          table={{ columns: ["Period", "Avg cost / shipment"], rows: trend.map((p) => [p.rangeLabel, p.avgCost === null ? "No data" : formatValue("currency", p.avgCost)]) }}
        >
          <LineChart
            unit="currency"
            label={`Line chart of illustrative average cost per shipment over the last ${filters.range} days`}
            categories={trend.map((p) => ({ label: p.label, title: p.rangeLabel }))}
            series={[{ id: "cost", name: "Avg cost / shipment", tone: "teal", values: trend.map((p) => p.avgCost) }]}
          />
        </ChartCard>

        <ChartCard
          className="xl:col-span-2"
          title="Cost comparison by carrier"
          description="Illustrative average cost per shipment, highest first."
          aside={<SimulatedBadge>Illustrative</SimulatedBadge>}
          table={{ columns: ["Carrier", "Shipments", "Avg cost / shipment"], rows: cost.byCarrier.map((r) => [r.label, r.shipments, formatValue("currency", r.avgCost)]) }}
        >
          <HBarChart
            unit="currency"
            xMax={costMax}
            label="Horizontal bar chart of illustrative average cost per shipment by carrier"
            segments={[{ id: "cost", name: "Avg cost / shipment", tone: "blue" }]}
            rows={cost.byCarrier.map((r) => ({ label: r.label, title: r.label, notes: [`${r.shipments.toLocaleString("en-US")} shipments`], values: [r.avgCost] }))}
          />
        </ChartCard>

        <ChartCard
          title="Cost comparison by facility"
          description="Illustrative average cost per shipment."
          aside={<SimulatedBadge>Illustrative</SimulatedBadge>}
          table={{ columns: ["Facility", "Shipments", "Avg cost / shipment"], rows: cost.byFacility.map((r) => [r.label, r.shipments, formatValue("currency", r.avgCost)]) }}
        >
          <HBarChart
            unit="currency"
            xMax={costMax}
            label="Horizontal bar chart of illustrative average cost per shipment by facility"
            segments={[{ id: "cost", name: "Avg cost / shipment", tone: "teal" }]}
            rows={cost.byFacility.map((r) => ({ label: r.label, title: r.label, notes: [`${r.shipments.toLocaleString("en-US")} shipments`], values: [r.avgCost] }))}
          />
        </ChartCard>
      </div>
    </div>
  );
}

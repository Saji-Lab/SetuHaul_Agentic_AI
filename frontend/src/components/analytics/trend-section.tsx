import type { AnalyticsSnapshot } from "@/types/analytics";
import { ChartCard } from "./analytics-shared";
import { BarChart, LineChart } from "./charts";
import type { ChartCategory } from "./chart-utils";

export function TrendSection({ snapshot }: { snapshot: AnalyticsSnapshot }) {
  const { trend, bucketDays, filters } = snapshot;
  const categories: ChartCategory[] = trend.map((p) => ({ label: p.label, title: p.rangeLabel }));
  const grain = bucketDays > 1 ? `${bucketDays}-day totals` : "daily totals";
  const rated = trend.filter((p) => p.onTimePct !== null);
  const min = rated.length ? Math.min(...rated.map((p) => p.onTimePct as number)) : 90;

  return (
    <div className="grid gap-6 xl:grid-cols-2">
      <ChartCard
        title="Shipment volume: on-time vs delayed"
        description={`Shipments delivered over the last ${filters.range} days (${grain}). Bar height is total volume.`}
        table={{
          columns: ["Period", "Total", "On time", "Delayed"],
          rows: trend.map((p) => [p.rangeLabel, p.shipments, p.onTime, p.delayed]),
        }}
      >
        <BarChart
          stacked
          showTotal
          unit="count"
          label={`Stacked bar chart of shipments delivered on time and delayed over the last ${filters.range} days`}
          categories={categories}
          series={[
            { id: "onTime", name: "On time", tone: "teal", values: trend.map((p) => p.onTime) },
            { id: "delayed", name: "Delayed", tone: "amber", values: trend.map((p) => p.delayed) },
          ]}
        />
      </ChartCard>

      <ChartCard
        title="On-time delivery rate"
        description={`Share of shipments delivered on time per ${bucketDays > 1 ? `${bucketDays}-day period` : "day"}.`}
        table={{
          columns: ["Period", "On-time %"],
          rows: trend.map((p) => [p.rangeLabel, p.onTimePct === null ? "No data" : `${p.onTimePct}%`]),
        }}
      >
        <LineChart
          unit="percent"
          label={`Line chart of the on-time delivery rate over the last ${filters.range} days`}
          categories={categories}
          yMin={Math.max(0, Math.floor(min / 5) * 5 - 5)}
          yMax={100}
          series={[{ id: "rate", name: "On-time %", tone: "teal", values: trend.map((p) => p.onTimePct) }]}
        />
      </ChartCard>
    </div>
  );
}

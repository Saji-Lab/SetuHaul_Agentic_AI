import { CheckCircle2, FlaskConical } from "lucide-react";
import type { PredictiveInsights, RiskCategory, RiskShipment } from "@/types/analytics";
import type { Facility } from "@/types/operations";
import { EmptyState } from "@/components/operations/empty-state";
import { Panel } from "@/components/operations/panel";
import { ShipmentLink, thClass } from "@/components/operations/facility-shared";
import { formatDateTime, formatDuration } from "@/lib/format";
import { cn } from "@/lib/utils";
import { ChartCard, RiskBadge, riskMeta } from "./analytics-shared";
import { BarChart, HBarChart } from "./charts";

const order: RiskCategory[] = ["low", "medium", "high", "critical"];

export function PredictiveSection({
  predictions,
  facilities,
}: {
  predictions: PredictiveInsights;
  facilities: Facility[];
}) {
  const { shipments, histogram, categoryCounts, atRiskCount, activeCount, appointmentGraceMinutes } = predictions;
  const facilityCode = (id: string) => facilities.find((f) => f.id === id)?.code ?? id;
  const highRisk = shipments.filter((s) => s.category === "high" || s.category === "critical");
  const topDelays = [...shipments].sort((a, b) => b.predictedDelayMinutes - a.predictedDelayMinutes).slice(0, 8);

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3 rounded-lg border border-violet-200 bg-violet-50 px-4 py-3 text-sm text-violet-900" role="note">
        <FlaskConical className="mt-0.5 size-4 shrink-0" aria-hidden />
        <p>
          <span className="font-semibold">Simulated predictions.</span> Probabilities and predicted ETAs come from a simple
          deterministic rule over mock shipment data. They are not output from a trained or deployed model and carry no
          accuracy claim. Predictions describe shipments active at the mock snapshot time, so the date range does not
          change them; the facility and carrier filters do.
        </p>
      </div>

      {shipments.length === 0 ? (
        <Panel title="Predictive ETA intelligence">
          <EmptyState icon={CheckCircle2} title="No active shipments in this scope" description="No in-flight shipments match the current facility and carrier filters. Clear a filter to see predictions." />
        </Panel>
      ) : (
        <>
          <section aria-label="Risk summary" className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            <div className="rounded-xl border border-border bg-card p-4 shadow-xs xl:col-span-1">
              <p className="text-sm font-medium text-muted-foreground">At risk of missing appointment</p>
              <p className="mt-2 text-3xl font-semibold tabular-nums">
                {atRiskCount}
                <span className="ml-1 text-base font-normal text-muted-foreground">of {activeCount}</span>
              </p>
              <p className="mt-1 text-xs text-muted-foreground">Predicted ETA more than {appointmentGraceMinutes} min after the scheduled ETA.</p>
            </div>
            {order.map((c) => (
              <div key={c} className="rounded-xl border border-border bg-card p-4 shadow-xs">
                <p className="text-sm font-medium text-muted-foreground">
                  <RiskBadge category={c} /> <span className="sr-only">risk</span>
                </p>
                <p className="mt-2 text-3xl font-semibold tabular-nums">{categoryCounts[c]}</p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {{ low: "Below 30% delay probability", medium: "30–49%", high: "50–69%", critical: "70% or higher" }[c]}
                </p>
              </div>
            ))}
          </section>

          <div className="grid gap-6 xl:grid-cols-2">
            <ChartCard
              title="Delay probability distribution"
              description="Active shipments grouped by simulated delay probability."
              aside={<span className="text-xs text-muted-foreground">Simulated</span>}
              table={{ columns: ["Probability band", "Risk category", "Shipments"], rows: histogram.map((b) => [b.label, riskMeta[b.category].label, b.count]) }}
            >
              <BarChart
                unit="count"
                label="Histogram of simulated delay probability across active shipments, coloured by risk category"
                categories={histogram.map((b) => ({ label: `${b.from}%`, title: `${b.label} · ${riskMeta[b.category].label}` }))}
                series={[
                  {
                    id: "count",
                    name: "Shipments",
                    tone: "blue",
                    values: histogram.map((b) => b.count),
                    barTones: histogram.map((b) => riskMeta[b.category].tone),
                  },
                ]}
              />
              <ul className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground" aria-label="Risk colour key">
                {order.map((c) => (
                  <li key={c} className="inline-flex items-center gap-1.5">
                    <span className={cn("size-2.5 rounded-sm", { low: "bg-emerald-500", medium: "bg-amber-500", high: "bg-orange-500", critical: "bg-red-500" }[c])} aria-hidden />
                    {riskMeta[c].label}
                  </li>
                ))}
              </ul>
            </ChartCard>

            <ChartCard
              title="Predicted vs scheduled ETA"
              description="Minutes after the scheduled ETA for the eight shipments with the largest predicted lateness."
              aside={<span className="text-xs text-muted-foreground">Simulated</span>}
              table={{
                columns: ["Shipment", "Scheduled ETA", "Current ETA", "Predicted ETA", "Predicted vs scheduled"],
                rows: topDelays.map((s) => [s.shipmentId, formatDateTime(s.scheduledEta), formatDateTime(s.currentEta), formatDateTime(s.predictedEta), `+${formatDuration(s.predictedDelayMinutes)}`]),
              }}
            >
              <HBarChart
                unit="minutes"
                label="Horizontal bar chart of current and predicted lateness against the scheduled ETA for the most delayed shipments"
                segments={[
                  { id: "slip", name: "Current slip vs schedule", tone: "blue" },
                  { id: "extra", name: "Additional predicted delay", tone: "amber" },
                ]}
                rows={topDelays.map((s) => ({
                  label: s.shipmentId,
                  title: `${s.shipmentId} · ${s.carrier}`,
                  notes: [`Scheduled ${formatDateTime(s.scheduledEta)}`, `Predicted ${formatDateTime(s.predictedEta)}`],
                  values: [s.currentSlipMinutes, s.predictedDelayMinutes - s.currentSlipMinutes],
                }))}
              />
            </ChartCard>
          </div>

          <HighRiskTable shipments={highRisk} facilityCode={facilityCode} />
        </>
      )}
    </div>
  );
}

function HighRiskTable({ shipments, facilityCode }: { shipments: RiskShipment[]; facilityCode: (id: string) => string }) {
  return (
    <Panel title="High-risk shipments" description="High and Critical simulated risk, highest probability first." aside={<span className="text-xs text-muted-foreground">Simulated</span>}>
      {shipments.length === 0 ? (
        <EmptyState icon={CheckCircle2} title="No high-risk shipments" description="Nothing in this scope is currently rated High or Critical." />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[56rem] text-left text-sm">
            <caption className="sr-only">High-risk shipments by simulated delay probability</caption>
            <thead className="border-b border-border bg-muted/50 text-xs text-muted-foreground">
              <tr>
                <th scope="col" className={thClass}>Shipment</th>
                <th scope="col" className={thClass}>Carrier</th>
                <th scope="col" className={thClass}>Facility</th>
                <th scope="col" className={thClass}>Delay probability</th>
                <th scope="col" className={thClass}>Risk</th>
                <th scope="col" className={thClass}>Scheduled ETA</th>
                <th scope="col" className={thClass}>Predicted ETA</th>
                <th scope="col" className={thClass}>Why (mock inputs)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {shipments.map((s) => (
                <tr key={s.shipmentId} className="align-top">
                  <td className="px-4 py-3">
                    <ShipmentLink id={s.shipmentId} />
                    <p className="mt-0.5 text-xs text-muted-foreground">{s.route}</p>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3">{s.carrier}</td>
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-xs">{facilityCode(s.facilityId)}</td>
                  <td className="whitespace-nowrap px-4 py-3 font-medium tabular-nums">{s.probability}%</td>
                  <td className="px-4 py-3"><RiskBadge category={s.category} /></td>
                  <td className="whitespace-nowrap px-4 py-3 tabular-nums">{formatDateTime(s.scheduledEta)}</td>
                  <td className="whitespace-nowrap px-4 py-3 tabular-nums">
                    {formatDateTime(s.predictedEta)}
                    <p className="text-xs text-muted-foreground">+{formatDuration(s.predictedDelayMinutes)} vs schedule</p>
                  </td>
                  <td className="max-w-72 px-4 py-3 text-xs text-muted-foreground">{s.factors.slice(0, 3).join(" · ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

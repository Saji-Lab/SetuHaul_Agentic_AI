import type { Metadata } from "next";
import { Suspense } from "react";
import { SearchX } from "lucide-react";
import { AnalyticsFilters } from "@/components/analytics/analytics-filters";
import { AnalyticsKpis } from "@/components/analytics/analytics-kpis";
import { SectionHeading, SimulatedBadge } from "@/components/analytics/analytics-shared";
import { CarrierTable } from "@/components/analytics/carrier-table";
import { CostSection } from "@/components/analytics/cost-section";
import { FacilitySection } from "@/components/analytics/facility-section";
import { FleetSection } from "@/components/analytics/fleet-section";
import { PredictiveSection } from "@/components/analytics/predictive-section";
import { TrendSection } from "@/components/analytics/trend-section";
import { EmptyState } from "@/components/operations/empty-state";
import { PageSkeleton, ScopeBanner } from "@/components/operations/facility-shared";
import { Panel } from "@/components/operations/panel";
import { parseCarrierParam, parseRangeParam } from "@/lib/analytics-scope";
import { parseFacilityParam } from "@/lib/facility-scope";
import { analyticsService } from "@/services/analytics";
import { operationsService } from "@/services/operations";

export const metadata: Metadata = { title: "Logistics Analytics · SetuHaul" };

type Props = { searchParams: Promise<{ [key: string]: string | string[] | undefined }> };

export default function AnalyticsPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<PageSkeleton label="Loading analytics" />}>
      <AnalyticsContent searchParams={searchParams} />
    </Suspense>
  );
}

async function AnalyticsContent({ searchParams }: Props) {
  const params = await searchParams;
  const [facilities, carriers] = await Promise.all([operationsService.getFacilities(), analyticsService.getCarriers()]);

  const requested = parseFacilityParam(params.facility);
  // An unknown facility ID is treated like "all", matching the other facility-scoped pages.
  const facility = facilities.find((f) => f.id === requested && f.id !== "all");
  const range = parseRangeParam(params.range);
  const carrier = parseCarrierParam(params.carrier, carriers);

  const snapshot = await analyticsService.getAnalytics({ range, facilityId: facility?.id, carrier });

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Logistics intelligence &amp; analytics</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Performance, risk, carrier, facility, fleet and cost analytics for {snapshot.periodLabel}. All figures are
          deterministic mock data for demonstration; none are live or financial records.
        </p>
      </div>

      <AnalyticsFilters range={range} carrier={carrier} carriers={carriers} facility={facility} />
      <ScopeBanner
        scope={facility?.id}
        facilities={facilities}
        asOf={snapshot.asOf}
        extra={`Showing ${snapshot.periodLabel}${carrier ? ` · ${carrier}` : " · all carriers"}.`}
      />

      {!snapshot.hasData ? (
        <Panel title="No analytics for these filters">
          <EmptyState
            icon={SearchX}
            title="No shipment history matches"
            description={`${carrier ?? "The selected carrier"} has no shipments${facility ? ` at ${facility.name}` : ""} in this mock dataset. Choose another carrier or facility, or use Clear filters.`}
          />
        </Panel>
      ) : (
        <>
          <section aria-labelledby="kpi-heading" className="space-y-4">
            <SectionHeading
              id="kpi-heading"
              title="Executive overview"
              description={`${snapshot.periodLabel}, compared with the previous ${range} days (${snapshot.previousPeriodLabel}).`}
            />
            <AnalyticsKpis kpis={snapshot.kpis} previousLabel={snapshot.previousPeriodLabel} />
          </section>

          <section aria-labelledby="trend-heading" className="space-y-4">
            <SectionHeading id="trend-heading" title="Shipment performance trends" description="Volume, punctuality and delivery performance over the selected range." />
            <TrendSection snapshot={snapshot} />
          </section>

          <section aria-labelledby="predictive-heading" className="space-y-4">
            <SectionHeading
              id="predictive-heading"
              title="Predictive ETA intelligence"
              description="Which in-flight shipments may miss their appointment."
              badge={<SimulatedBadge>Simulated · mock data</SimulatedBadge>}
            />
            <PredictiveSection predictions={snapshot.predictions} facilities={facilities} />
          </section>

          <section aria-labelledby="carrier-heading" className="space-y-4">
            <SectionHeading id="carrier-heading" title="Carrier performance" description="How each carrier compares on reliability and SLA compliance." />
            <CarrierTable carriers={snapshot.carrierPerformance} periodLabel={snapshot.periodLabel} />
          </section>

          <section aria-labelledby="facility-heading" className="space-y-4">
            <SectionHeading id="facility-heading" title="Facility intelligence" description="Dock pressure, queue time and inbound delays by facility." />
            <FacilitySection facilities={snapshot.facilities} periodLabel={snapshot.periodLabel} />
          </section>

          <section aria-labelledby="fleet-heading" className="space-y-4">
            <SectionHeading id="fleet-heading" title="Fleet efficiency" description="Vehicle availability and capacity use." />
            <FleetSection fleet={snapshot.fleet} periodLabel={snapshot.periodLabel} />
          </section>

          <section aria-labelledby="cost-heading" className="space-y-4">
            <SectionHeading
              id="cost-heading"
              title="Cost intelligence"
              description="Illustrative cost per shipment. These are mock values, not actual SetuHaul financial records."
              badge={<SimulatedBadge>Illustrative mock data</SimulatedBadge>}
            />
            <CostSection snapshot={snapshot} />
          </section>
        </>
      )}
    </div>
  );
}

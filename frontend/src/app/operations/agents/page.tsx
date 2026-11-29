import type { Metadata } from "next";
import { Suspense } from "react";
import {
  ActivityFeed,
  AgentRegistry,
  AgentSummaryCards,
  FailedAlerts,
  PendingRecommendations,
  PerformanceOverview,
} from "@/components/operations/agent-panels";
import { AgentTaskQueue } from "@/components/operations/agent-task-queue";
import { MockNotice } from "@/components/operations/exception-approval-shared";
import { PageSkeleton, ScopeBanner } from "@/components/operations/facility-shared";
import { parseFacilityParam } from "@/lib/facility-scope";
import { operationsService } from "@/services/operations";

export const metadata: Metadata = { title: "Agent Command Center · SetuHaul" };

type Props = { searchParams: Promise<{ [key: string]: string | string[] | undefined }> };

export default function AgentCommandCenterPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<PageSkeleton label="Loading agent command center" />}>
      <AgentCommandCenterContent searchParams={searchParams} />
    </Suspense>
  );
}

async function AgentCommandCenterContent({ searchParams }: Props) {
  const facilityId = parseFacilityParam((await searchParams).facility);
  const [overview, tasks, activity, facilities] = await Promise.all([
    operationsService.getAgents(facilityId),
    operationsService.getAgentTasks({ facilityId }),
    operationsService.getAgentActivity(facilityId),
    operationsService.getFacilities(),
  ]);
  const scope = overview.scope === "all" ? undefined : overview.scope;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Agent Command Center</h1>
        <p className="mt-1 text-sm text-muted-foreground">Monitor the SetuHaul AI agents, their tasks and the recommendations waiting for review.</p>
      </div>
      <ScopeBanner scope={overview.scope} facilities={facilities} asOf={overview.asOf} extra="Agent status is network-wide." />
      <MockNotice>
        <span className="font-medium">Simulated agent activity.</span> No agent is running. Agents, tasks, tool calls and
        recommendations are illustrative sample records, and nothing here triggers real logistics actions.
      </MockNotice>

      <AgentSummaryCards summary={overview.summary} />
      <AgentRegistry agents={overview.agents} scope={scope} />

      <div className="grid items-start gap-6 xl:grid-cols-2">
        <PendingRecommendations tasks={tasks.items} facilities={facilities} scope={scope} />
        <FailedAlerts tasks={tasks.items} facilities={facilities} scope={scope} />
      </div>

      <PerformanceOverview agents={overview.agents} scope={scope} />
      {/* key resets filters when the facility changes */}
      <AgentTaskQueue
        key={overview.scope}
        tasks={tasks.items}
        agents={overview.agents.map((a) => a.agent)}
        facilities={facilities}
        scope={scope}
      />
      <ActivityFeed events={activity.items} facilities={facilities} scope={scope} limit={12} />
    </div>
  );
}

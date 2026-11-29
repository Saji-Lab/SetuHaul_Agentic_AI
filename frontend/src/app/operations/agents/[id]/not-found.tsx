import Link from "next/link";
import { SearchX } from "lucide-react";
import { EmptyState } from "@/components/operations/empty-state";

export default function AgentNotFound() {
  return (
    <div className="space-y-6">
      <h1 className="text-2xl font-semibold tracking-tight">Agent not found</h1>
      <div className="rounded-xl border border-border bg-card">
        <EmptyState
          icon={SearchX}
          title="We couldn't find that agent"
          description="The agent ID may be mistyped, or it isn't in the sample registry."
          action={
            <Link
              href="/operations/agents"
              className="mt-4 inline-flex h-8 items-center rounded-lg border border-border bg-card px-3 text-sm font-medium outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              Back to Agent Command Center
            </Link>
          }
        />
      </div>
    </div>
  );
}

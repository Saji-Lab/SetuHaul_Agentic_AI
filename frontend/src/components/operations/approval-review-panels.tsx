import type { ApprovalDetail } from "@/types/operations";
import { BulletList, SubHeading } from "./exception-detail-panels";
import { ConfidenceMeter, RiskBadge, SimulatedTag } from "./exception-approval-shared";
import { Panel } from "./panel";

export function BusinessContextPanel({ approval }: { approval: ApprovalDetail }) {
  const c = approval.context;
  const items: [string, string][] = [
    ["What happened?", c.whatHappened],
    ["Why is an action required?", c.whyActionRequired],
    ["What is the operational impact?", c.operationalImpact],
    ["What happens if no action is taken?", c.ifNoAction],
  ];
  return (
    <Panel title="Business context">
      <dl className="grid gap-x-6 gap-y-4 px-5 py-4 sm:grid-cols-2">
        {items.map(([q, a]) => (
          <div key={q}>
            <dt className="text-xs uppercase tracking-wide text-muted-foreground">{q}</dt>
            <dd className="mt-0.5 text-sm">{a}</dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}

export function RecommendationPanel({ approval }: { approval: ApprovalDetail }) {
  const r = approval.recommendation;
  return (
    <Panel
      title="AI recommendation"
      description="Illustrative mock recommendation, not real model output"
      aside={<SimulatedTag>Simulated AI · illustrative</SimulatedTag>}
    >
      <div className="space-y-5 px-5 py-4">
        <div><SubHeading>Recommended action</SubHeading><p className="text-sm font-medium">{r.action}</p></div>
        <div><SubHeading>Reasoning</SubHeading><p className="text-sm">{r.rationale}</p></div>
        <div><SubHeading>Supporting evidence</SubHeading><BulletList items={r.supportingEvidence} /></div>
        <div className="grid gap-5 sm:grid-cols-2">
          <div><SubHeading>Confidence</SubHeading><ConfidenceMeter pct={r.confidencePct} /></div>
          <div><SubHeading>Estimated risk</SubHeading><RiskBadge risk={r.risk} /></div>
        </div>
        <div><SubHeading>Expected operational impact</SubHeading><p className="text-sm">{r.expectedImpact}</p></div>
      </div>
    </Panel>
  );
}

export function AlternativesPanel({ approval }: { approval: ApprovalDetail }) {
  return (
    <Panel title="Alternatives" description="Other actions the reviewer could consider (illustrative)">
      <ul className="divide-y divide-border">
        {approval.alternatives.map((a) => (
          <li key={a.id} className="space-y-2 px-5 py-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold">{a.title}</h3>
              <RiskBadge risk={a.risk} />
            </div>
            <p className="text-sm text-muted-foreground">{a.description}</p>
            <dl className="grid gap-3 text-sm sm:grid-cols-2">
              <div><dt className="text-xs uppercase tracking-wide text-muted-foreground">Expected benefit</dt><dd>{a.benefit}</dd></div>
              <div><dt className="text-xs uppercase tracking-wide text-muted-foreground">Potential downside</dt><dd>{a.downside}</dd></div>
            </dl>
          </li>
        ))}
      </ul>
    </Panel>
  );
}

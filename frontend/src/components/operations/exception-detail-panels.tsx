import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, ClipboardCheck, Sparkles } from "lucide-react";
import type { ApprovalRecord, ExceptionDetail, Facility, FacilityScope } from "@/types/operations";
import { formatDateTime, formatDuration } from "@/lib/format";
import { withFacility } from "@/lib/facility-scope";
import { cn } from "@/lib/utils";
import { ApprovalLiveStatus } from "./approval-live-status";
import { StatusBadge } from "./badges";
import { EtaCell } from "./eta-cell";
import {
  ConfidenceMeter,
  ExceptionSeverityBadge,
  ExceptionStatusBadge,
  FacilityMismatchNotice,
  Field,
  MockNotice,
  SimulatedTag,
  facilityName,
} from "./exception-approval-shared";
import { Panel } from "./panel";

export function ExceptionOverview({ exception: e, facilities }: { exception: ExceptionDetail; facilities: Facility[] }) {
  return (
    <Panel title="Exception overview">
      <dl className="grid gap-x-6 gap-y-4 px-5 py-4 sm:grid-cols-2">
        <Field label="Exception ID"><span className="font-mono">{e.id}</span></Field>
        <Field label="Type">{e.type}</Field>
        <Field label="Severity"><ExceptionSeverityBadge severity={e.severity} /></Field>
        <Field label="Status"><ExceptionStatusBadge status={e.status} /></Field>
        <Field label="Detected">{formatDateTime(e.detectedAt)}</Field>
        <Field label="Facility">{facilityName(facilities, e.facilityId)}</Field>
        <Field label="Assigned owner">{e.owner ?? <span className="font-normal text-muted-foreground">Unassigned</span>}</Field>
        <Field label="Carrier">{e.carrier}</Field>
      </dl>
    </Panel>
  );
}

export function RelatedShipmentPanel({ exception: e }: { exception: ExceptionDetail }) {
  const s = e.shipment;
  return (
    <Panel
      title="Related shipment"
      aside={
        <Link
          href={`/operations/shipments/${s.id}`}
          className="inline-flex items-center gap-1 rounded text-sm font-medium text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          Open shipment <ArrowRight className="size-4" aria-hidden />
        </Link>
      }
    >
      <dl className="grid gap-x-6 gap-y-4 px-5 py-4 sm:grid-cols-2">
        <Field label="Shipment ID"><span className="font-mono">{s.id}</span></Field>
        <Field label="Status"><StatusBadge status={s.status} /></Field>
        <Field label="Origin">{s.origin}</Field>
        <Field label="Destination">{s.destination}</Field>
        <Field label="Carrier">{s.carrier}</Field>
        <Field label="Current ETA">
          {s.status === "delivered" ? <span className="font-normal text-muted-foreground">Delivered</span> : <EtaCell planned={s.plannedEta} eta={s.eta} />}
        </Field>
      </dl>
    </Panel>
  );
}

export function InvestigationTimeline({ exception: e }: { exception: ExceptionDetail }) {
  return (
    <Panel title="Investigation timeline" description="Steps marked Simulated AI are illustrative mock output">
      <ol className="px-5 py-4">
        {e.timeline.map((ev, i) => (
          <li key={ev.id} className="relative flex gap-3 pb-5 last:pb-0">
            {i < e.timeline.length - 1 && <span aria-hidden className="absolute left-[11px] top-6 h-[calc(100%-1.5rem)] w-0.5 bg-border" />}
            <span
              aria-hidden
              className={cn(
                "relative z-10 flex size-6 shrink-0 items-center justify-center rounded-full border-2",
                ev.simulated ? "border-amber-400 bg-amber-50 text-amber-700" : "border-primary bg-primary text-primary-foreground",
              )}
            >
              {ev.simulated ? <Sparkles className="size-3" /> : <Check className="size-3.5" />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
                {ev.label}
                {ev.simulated && <SimulatedTag />}
              </p>
              <p className="text-xs text-muted-foreground">{formatDateTime(ev.at)}</p>
              <p className="mt-0.5 text-sm text-muted-foreground">{ev.detail}</p>
            </div>
          </li>
        ))}
      </ol>
    </Panel>
  );
}

export function BulletList({ items }: { items: string[] }) {
  return (
    <ul className="list-disc space-y-1 pl-5 text-sm">
      {items.map((t, index) => <li key={`${t}-${index}`}>{t}</li>)}
    </ul>
  );
}

export function SubHeading({ children }: { children: React.ReactNode }) {
  return <h3 className="mb-1.5 text-xs font-medium uppercase tracking-wide text-muted-foreground">{children}</h3>;
}

export function EvidencePanel({ exception: e }: { exception: ExceptionDetail }) {
  const ev = e.evidence;
  return (
    <Panel title="Evidence" description="Illustrative observations gathered for this exception">
      <div className="space-y-5 px-5 py-4">
        <div><SubHeading>Observations</SubHeading><BulletList items={ev.observations} /></div>
        <div>
          <SubHeading>Relevant shipment events</SubHeading>
          {ev.shipmentEvents.length > 0 ? (
            <ul className="divide-y divide-border rounded-lg border border-border text-sm">
              {ev.shipmentEvents.map((s) => (
                <li key={`${s.at}-${s.text}`} className="flex flex-wrap justify-between gap-2 px-3 py-2">
                  <span>{s.text}</span>
                  <span className="text-xs text-muted-foreground">{formatDateTime(s.at)}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">No shipment events recorded.</p>
          )}
        </div>
        <div>
          <SubHeading>Delay information</SubHeading>
          <p className="text-sm">
            {ev.delayMinutes > 0
              ? `Current ETA is ${formatDuration(ev.delayMinutes)} later than the original plan.`
              : "The current ETA matches the original plan."}
          </p>
        </div>
        <div>
          <SubHeading>Facility and dock context</SubHeading>
          <p className="text-sm">
            {ev.facilityContext ?? <span className="text-muted-foreground">No current dock or yard context is recorded for this exception.</span>}
          </p>
        </div>
      </div>
    </Panel>
  );
}

export function AiInvestigationPanel({ exception: e }: { exception: ExceptionDetail }) {
  const inv = e.investigation;
  return (
    <Panel title="AI investigation" aside={<SimulatedTag>Simulated AI · illustrative</SimulatedTag>}>
      <div className="space-y-5 px-5 py-4">
        <div><SubHeading>Problem summary</SubHeading><p className="text-sm">{inv.problemSummary}</p></div>
        <div><SubHeading>Potential contributing factors</SubHeading><BulletList items={inv.contributingFactors} /></div>
        <div><SubHeading>Suggested corrective action</SubHeading><p className="text-sm font-medium">{inv.suggestedAction}</p></div>
        <div><SubHeading>Confidence</SubHeading><ConfidenceMeter pct={inv.confidencePct} /></div>
        <div><SubHeading>Supporting evidence</SubHeading><BulletList items={inv.supportingEvidence} /></div>
      </div>
    </Panel>
  );
}

export function NextActionPanel({
  exception: e,
  approval,
  scope,
}: {
  exception: ExceptionDetail;
  approval: ApprovalRecord | null;
  scope: FacilityScope;
}) {
  return (
    <Panel title="Recommended next action">
      <div className="space-y-4 px-5 py-4">
        <p className="text-sm font-medium">{e.recommendedAction}</p>
        {approval ? (
          <div className="rounded-lg border border-border p-3 text-sm">
            <p className="flex flex-wrap items-center justify-between gap-2">
              <span><span className="font-mono text-[13px] font-medium">{approval.id}</span> · {approval.requestType}</span>
              <ApprovalLiveStatus approval={approval} />
            </p>
            <Link
              href={withFacility(`/operations/approvals/${approval.id}`, scope)}
              className="mt-2 inline-flex items-center gap-1.5 rounded font-medium text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <ClipboardCheck className="size-4" aria-hidden /> Open approval review
            </Link>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No approval request has been raised for this exception.</p>
        )}
        <p className="text-xs text-muted-foreground">
          This page only displays the recommendation. No operational action is executed from here.
        </p>
      </div>
    </Panel>
  );
}

/** The full exception detail layout. Shared by the server page and the client fallback for generated exceptions. */
export function ExceptionDetailView({
  exception,
  facilities,
  approval,
  scope,
}: {
  exception: ExceptionDetail;
  facilities: Facility[];
  approval: ApprovalRecord | null;
  scope: FacilityScope;
}) {
  return (
    <div className="space-y-6">
      <Link
        href={withFacility("/operations/exceptions", scope)}
        className="inline-flex items-center gap-1.5 rounded text-sm font-medium text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        <ArrowLeft className="size-4" aria-hidden /> Back to exceptions
      </Link>

      <div>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="font-mono text-2xl font-semibold tracking-tight">{exception.id}</h1>
          <ExceptionSeverityBadge severity={exception.severity} />
          <ExceptionStatusBadge status={exception.status} />
        </div>
        <p className="mt-1 text-sm text-muted-foreground">
          {exception.type} · {exception.shipmentId}
        </p>
      </div>

      <FacilityMismatchNotice scope={scope} recordFacilityId={exception.facilityId} facilities={facilities} />
      <MockNotice>
        <span className="font-medium">Illustrative data.</span> The investigation, evidence and AI analysis on this
        page are simulated sample content, not live findings or real model output.
      </MockNotice>

      <div className="grid items-start gap-6 xl:grid-cols-3">
        <div className="space-y-6 xl:col-span-2">
          <ExceptionOverview exception={exception} facilities={facilities} />
          <RelatedShipmentPanel exception={exception} />
          <EvidencePanel exception={exception} />
          <AiInvestigationPanel exception={exception} />
        </div>
        <div className="space-y-6">
          <NextActionPanel exception={exception} approval={approval} scope={scope} />
          <InvestigationTimeline exception={exception} />
        </div>
      </div>
    </div>
  );
}

import { CheckCircle2 } from "lucide-react";
import type { ShipmentDetail } from "@/types/operations";
import { formatDateTime } from "@/lib/format";
import { ApprovalStatusBadge, SeverityBadge } from "./badges";
import { EtaCell } from "./eta-cell";
import { Panel } from "./panel";

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs uppercase tracking-wide text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm font-medium">{children}</dd>
    </div>
  );
}

const none = <span className="font-normal text-muted-foreground">Not yet available</span>;

export function ShipmentOverview({ shipment: s }: { shipment: ShipmentDetail }) {
  return (
    <Panel title="Route and schedule">
      <dl className="grid gap-x-6 gap-y-4 px-5 py-4 sm:grid-cols-2">
        <Field label="Origin">{s.origin}</Field>
        <Field label="Destination">{s.destination}</Field>
        <Field label="Carrier">{s.carrier}</Field>
        <Field label="Planned ETA">{formatDateTime(s.plannedEta)}</Field>
        <Field label="Current ETA">
          {s.status === "delivered" ? <span className="font-normal text-muted-foreground">None, shipment delivered</span> : <EtaCell planned={s.plannedEta} eta={s.eta} />}
        </Field>
        <Field label="Actual arrival">
          {s.actualEta ? formatDateTime(s.actualEta) : s.status === "delivered" ? <span className="font-normal text-muted-foreground">Not recorded</span> : none}
        </Field>
      </dl>
    </Panel>
  );
}

export function ExceptionDetails({ shipment: s }: { shipment: ShipmentDetail }) {
  return (
    <Panel title="Exception details">
      {s.exception ? (
        <div className="space-y-3 px-5 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <SeverityBadge severity={s.exception.severity} />
            <span className="text-sm font-medium">{s.exception.summary}</span>
          </div>
          {s.relatedExceptions.length > 0 && (
            <ul className="divide-y divide-border rounded-lg border border-border text-sm">
              {s.relatedExceptions.map((e) => (
                <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
                  <span>
                    <span className="font-mono text-[13px]">{e.id}</span> · {e.type}
                  </span>
                  <span className="text-xs text-muted-foreground">Reported {formatDateTime(e.reportedAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <p className="flex items-center gap-2 px-5 py-4 text-sm text-muted-foreground">
          <CheckCircle2 className="size-4 text-emerald-600" aria-hidden /> No exceptions recorded for this shipment.
        </p>
      )}
    </Panel>
  );
}

export function RelatedInformation({ shipment: s }: { shipment: ShipmentDetail }) {
  return (
    <Panel title="Related operational information">
      <div className="space-y-4 px-5 py-4">
        <div>
          <h3 className="text-xs uppercase tracking-wide text-muted-foreground">Approval requests</h3>
          {s.relatedApprovals.length > 0 ? (
            <ul className="mt-2 space-y-2">
              {s.relatedApprovals.map((a) => (
                <li key={a.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                  <span>
                    <span className="font-mono text-[13px]">{a.id}</span> · {a.type}
                  </span>
                  <ApprovalStatusBadge status={a.status} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-1 text-sm text-muted-foreground">No approval requests linked to this shipment.</p>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          Facility, dock and trailer assignments will appear here once those modules are built.
        </p>
      </div>
    </Panel>
  );
}

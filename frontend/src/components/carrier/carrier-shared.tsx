import { AlertTriangle } from "lucide-react";
import type { ShipmentException } from "@/types/operations";

export const controlClass =
  "h-9 rounded-lg border border-input bg-background px-3 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50";

export const linkClass =
  "rounded text-primary outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50";

export function ExceptionCell({ exception }: { exception: ShipmentException | null }) {
  if (!exception) return <span className="text-muted-foreground">None</span>;
  return (
    <span className="inline-flex items-start gap-1.5 text-sm">
      <AlertTriangle className={`mt-0.5 size-3.5 shrink-0 ${exception.severity === "high" ? "text-red-600" : "text-amber-600"}`} aria-hidden />
      {exception.summary}
    </span>
  );
}

import Link from "next/link";
import { PackageSearch } from "lucide-react";
import { EmptyState } from "@/components/operations/empty-state";
import { bigPrimaryClass } from "@/components/driver/driver-ui";

export default function DriverShipmentNotFound() {
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold tracking-tight">Shipment not found</h1>
      <div className="rounded-2xl border border-border bg-card">
        <EmptyState
          icon={PackageSearch}
          title="That shipment isn't assigned to you"
          description="Check the shipment ID, or go back to your list."
          action={
            <Link href="/driver/shipments" className={`${bigPrimaryClass} mt-4`}>
              Back to my shipments
            </Link>
          }
        />
      </div>
    </div>
  );
}

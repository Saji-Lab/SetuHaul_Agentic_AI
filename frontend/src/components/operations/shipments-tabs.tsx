import Link from "next/link";
import { cn } from "@/lib/utils";

const tabs = [
  { id: "all", label: "All shipments", href: "/operations/shipments" },
  { id: "inbound", label: "Inbound monitoring", href: "/operations/shipments/inbound" },
] as const;

export type ShipmentsTabId = (typeof tabs)[number]["id"];

/** Section switcher shown at the top of the shipments list and inbound pages. */
export function ShipmentsTabs({ active }: { active: ShipmentsTabId }) {
  return (
    <nav aria-label="Shipment views" className="flex gap-1 overflow-x-auto border-b border-border">
      {tabs.map((t) => (
        <Link
          key={t.id}
          href={t.href}
          aria-current={t.id === active ? "page" : undefined}
          className={cn(
            "-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
            t.id === active
              ? "border-primary text-foreground"
              : "border-transparent text-muted-foreground hover:text-foreground",
          )}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

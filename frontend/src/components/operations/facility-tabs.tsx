import Link from "next/link";
import { withFacility } from "@/lib/facility-scope";
import { cn } from "@/lib/utils";

const tabs = [
  { id: "overview", label: "Facility overview", href: "/operations/facilities" },
  { id: "docks", label: "Docks & queue", href: "/operations/facilities/docks" },
] as const;

export type FacilityTabId = (typeof tabs)[number]["id"];

/** Section switcher for the facilities pages. Keeps the selected facility in the links. */
export function FacilityTabs({ active, facilityId }: { active: FacilityTabId; facilityId: string | undefined }) {
  return (
    <nav aria-label="Facility views" className="flex gap-1 overflow-x-auto border-b border-border">
      {tabs.map((t) => (
        <Link
          key={t.id}
          href={withFacility(t.href, facilityId)}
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

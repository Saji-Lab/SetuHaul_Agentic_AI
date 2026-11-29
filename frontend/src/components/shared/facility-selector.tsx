"use client";

import { Menu } from "@base-ui/react/menu";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Check, ChevronDown, Info, MapPin } from "lucide-react";
import type { Facility } from "@/types/operations";
import { FACILITY_PARAM } from "@/lib/facility-scope";
import { isFacilityScopedPath } from "./nav-items";
import { menuItemClass, menuPopupClass, menuTriggerClass } from "./menu-styles";

/**
 * Facility selector. The selection lives in the URL (`?facility=chi-01`), so server
 * pages can read it, links are shareable, and no client state needs lifting.
 *
 * Only facility-scoped pages (Facilities, Dock Monitoring, Fleet Scheduling, Exceptions, Approvals,
 * Appointments) apply it. Dashboard, Shipments and the rest still show network-wide
 * mock data, and the menu says so. Selecting "All facilities" removes the parameter.
 */
export function FacilitySelector({ facilities }: { facilities: Facility[] }) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();

  const selectedId = searchParams.get(FACILITY_PARAM) ?? "all";
  const current = facilities.find((f) => f.id === selectedId) ?? facilities[0];
  const scoped = isFacilityScopedPath(pathname);

  const select = (id: string) => {
    const next = new URLSearchParams(searchParams.toString());
    if (id === "all") next.delete(FACILITY_PARAM);
    else next.set(FACILITY_PARAM, id);
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname);
  };

  return (
    <Menu.Root>
      <Menu.Trigger
        className={menuTriggerClass}
        aria-label={`Facility: ${current.name}. ${scoped ? "Filters this page." : "Does not filter this page."}`}
      >
        <MapPin className="size-4 text-sidebar-primary" aria-hidden />
        <span className="max-w-32 truncate sm:max-w-56">{current.name}</span>
        {!scoped && (
          <span className="hidden rounded bg-muted px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-muted-foreground md:inline">
            Not applied here
          </span>
        )}
        <ChevronDown className="size-4 text-muted-foreground" aria-hidden />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="start" sideOffset={6}>
          <Menu.Popup className={menuPopupClass}>
            {facilities.map((f) => (
              <Menu.Item key={f.id} className={menuItemClass} onClick={() => select(f.id)}>
                <span className="flex-1">
                  {f.name}
                  <span className="ml-2 font-mono text-xs text-muted-foreground">{f.code}</span>
                </span>
                {f.id === current.id && <Check className="size-4 text-sidebar-primary" aria-hidden />}
              </Menu.Item>
            ))}
            <div className="mt-1 flex items-start gap-2 border-t border-border px-2.5 py-2 text-xs text-muted-foreground">
              <Info className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              Filters Facilities, Docks, Fleet, Appointments, Exceptions, Approvals, Agent tasks and Analytics. Other pages show
              network-wide mock data.
            </div>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

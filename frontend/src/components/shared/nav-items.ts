import {
  AlertTriangle,
  BarChart3,
  Bot,
  Building2,
  CalendarCheck,
  CalendarClock,
  ClipboardCheck,
  LayoutDashboard,
  Package,
  Warehouse,
  type LucideIcon,
} from "lucide-react";

export interface NavItem {
  label: string;
  href: string;
  icon: LucideIcon;
  /** True when the page reads the `?facility=` selection. */
  facilityScoped?: boolean;
  /** Extra route prefixes that belong to this entry, e.g. detail pages that live outside its own path. */
  alsoMatches?: string[];
}

export const navItems: NavItem[] = [
  { label: "Overview", href: "/operations/dashboard", icon: LayoutDashboard },
  { label: "Shipments", href: "/operations/shipments", icon: Package },
  { label: "Facilities", href: "/operations/facilities", icon: Building2, facilityScoped: true },
  { label: "Dock Monitoring", href: "/operations/facilities/docks", icon: Warehouse, facilityScoped: true },
  { label: "Fleet Scheduling", href: "/operations/fleet/scheduling", icon: CalendarClock, facilityScoped: true },
  { label: "Appointments", href: "/operations/appointments", icon: CalendarCheck, facilityScoped: true },
  { label: "Exceptions", href: "/operations/exceptions", icon: AlertTriangle, facilityScoped: true },
  { label: "Approvals", href: "/operations/approvals", icon: ClipboardCheck, facilityScoped: true },
  {
    label: "Agent Command Center",
    href: "/operations/agents",
    icon: Bot,
    facilityScoped: true,
    alsoMatches: ["/operations/agent-tasks"],
  },
  { label: "Analytics", href: "/operations/analytics", icon: BarChart3, facilityScoped: true },
];

const prefixesOf = (i: NavItem) => [i.href, ...(i.alsoMatches ?? [])];
const matchLength = (i: NavItem, pathname: string) =>
  Math.max(0, ...prefixesOf(i).filter((p) => pathname === p || pathname.startsWith(`${p}/`)).map((p) => p.length));

/** The nav item whose href is the longest prefix of `pathname`, so nested routes highlight only one entry. */
export function findActiveNavItem(pathname: string): NavItem | undefined {
  return navItems
    .filter((i) => matchLength(i, pathname) > 0)
    .sort((a, b) => matchLength(b, pathname) - matchLength(a, pathname))[0];
}

export function isFacilityScopedPath(pathname: string): boolean {
  return findActiveNavItem(pathname)?.facilityScoped === true;
}

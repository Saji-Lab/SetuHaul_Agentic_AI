"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, Menu, Package, Users, X, type LucideIcon } from "lucide-react";
import type { CarrierProfile } from "@/types/carrier";
import { cn } from "@/lib/utils";
import { BrandLogo } from "@/components/shared/brand-logo";

const navItems: { label: string; href: string; icon: LucideIcon }[] = [
  { label: "Dashboard", href: "/carrier/dashboard", icon: LayoutDashboard },
  { label: "Shipments", href: "/carrier/shipments", icon: Package },
  { label: "Drivers", href: "/carrier/drivers", icon: Users },
];

/** Carrier Portal chrome: fixed sidebar on desktop, slide-over menu on small screens. */
export function CarrierShell({ carrier, children }: { carrier: CarrierProfile; children: React.ReactNode }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  return (
    <div className="min-h-screen">
      <div
        onClick={() => setOpen(false)}
        aria-hidden
        className={cn("fixed inset-0 z-30 bg-slate-900/40 transition-opacity lg:hidden", open ? "opacity-100" : "pointer-events-none opacity-0")}
      />
      <aside
        aria-label="Carrier navigation"
        className={cn(
          "fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-sidebar-border bg-sidebar transition-transform duration-200 lg:translate-x-0",
          open ? "translate-x-0 shadow-xl" : "-translate-x-full",
        )}
      >
        <div className="flex h-16 items-center justify-between px-5">
          <BrandLogo href="/carrier/dashboard" />
          <button type="button" onClick={() => setOpen(false)} aria-label="Close navigation" className="rounded-md p-1.5 text-muted-foreground hover:bg-muted lg:hidden">
            <X className="size-5" />
          </button>
        </div>
        <nav className="flex-1 space-y-1 px-3 py-2">
          <p className="px-3 pb-2 pt-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Carrier Portal</p>
          {navItems.map(({ label, href, icon: Icon }) => {
            const active = pathname === href || pathname.startsWith(`${href}/`);
            return (
              <Link
                key={href}
                href={href}
                onClick={() => setOpen(false)}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium outline-none transition-colors focus-visible:ring-3 focus-visible:ring-ring/50",
                  active ? "bg-sidebar-accent text-sidebar-accent-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                )}
              >
                <Icon className={cn("size-[18px] shrink-0", active && "text-sidebar-primary")} aria-hidden />
                {label}
              </Link>
            );
          })}
        </nav>
        <div className="border-t border-sidebar-border p-4 text-xs text-muted-foreground">
          <p className="font-medium text-foreground">{carrier.name}</p>
          <p>Carrier Portal · Mock data</p>
        </div>
      </aside>

      <div className="flex min-h-screen flex-col lg:pl-64">
        <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-border bg-card/95 px-4 backdrop-blur sm:px-6">
          <button type="button" onClick={() => setOpen(true)} aria-label="Open navigation" aria-expanded={open} className="rounded-md p-2 hover:bg-muted lg:hidden">
            <Menu className="size-5" />
          </button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{carrier.name}</p>
            <p className="text-xs text-muted-foreground">Carrier Portal</p>
          </div>
          <div className="flex items-center gap-2 text-right text-xs leading-tight">
            <span className="hidden sm:block">
              <span className="block font-semibold">{carrier.contactName}</span>
              <span className="text-muted-foreground">Fleet manager (demo)</span>
            </span>
            <span className="flex size-9 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground" aria-hidden>
              {carrier.initials}
            </span>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 sm:px-6">{children}</main>
      </div>
    </div>
  );
}

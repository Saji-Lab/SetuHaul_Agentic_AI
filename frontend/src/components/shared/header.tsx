"use client";

import { Suspense } from "react";
import { Menu } from "@base-ui/react/menu";
import { Bell, ChevronDown, LogOut, Menu as MenuIcon, Settings, User } from "lucide-react";
import type { Facility, UserIdentity } from "@/types/operations";
import { FacilitySelector } from "./facility-selector";
import { menuItemClass, menuPopupClass } from "./menu-styles";

function NotificationsMenu() {
  return (
    <Menu.Root>
      <Menu.Trigger
        aria-label="Notifications (placeholder)"
        className="relative rounded-lg p-2 text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50 data-[popup-open]:bg-muted"
      >
        <Bell className="size-5" />
        <span className="absolute right-2 top-2 size-2 rounded-full bg-destructive ring-2 ring-background" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={6}>
          <Menu.Popup className={menuPopupClass}>
            <div className="px-2.5 py-2">
              <p className="text-sm font-medium">Notifications</p>
              <p className="mt-0.5 text-xs text-muted-foreground">
                Placeholder: live notifications are not connected yet.
              </p>
            </div>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

function UserMenu({ user }: { user: UserIdentity }) {
  return (
    <Menu.Root>
      <Menu.Trigger
        aria-label="User menu"
        className="flex items-center gap-2 rounded-full p-0.5 outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:rounded-lg sm:py-1 sm:pl-1 sm:pr-2 sm:hover:bg-muted"
      >
        <span className="flex size-8 items-center justify-center rounded-full bg-primary text-xs font-semibold text-primary-foreground">
          {user.initials}
        </span>
        <span className="hidden text-left leading-tight md:block">
          <span className="block text-sm font-medium">{user.name}</span>
          <span className="block text-xs text-muted-foreground">{user.role}</span>
        </span>
        <ChevronDown className="hidden size-4 text-muted-foreground sm:block" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner align="end" sideOffset={6}>
          <Menu.Popup className={menuPopupClass}>
            <div className="border-b border-border px-2.5 py-2">
              <p className="text-sm font-medium">{user.name}</p>
              <p className="text-xs text-muted-foreground">{user.email}</p>
              <p className="mt-1 text-[11px] text-muted-foreground">Mock identity</p>
            </div>
            <div className="pt-1">
              {[
                { label: "Profile", icon: User },
                { label: "Preferences", icon: Settings },
                { label: "Sign out", icon: LogOut },
              ].map(({ label, icon: Icon }) => (
                <Menu.Item key={label} disabled className={menuItemClass}>
                  <Icon className="size-4" />
                  <span className="flex-1">{label}</span>
                  <span className="text-[10px] uppercase tracking-wide text-muted-foreground">Soon</span>
                </Menu.Item>
              ))}
            </div>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

export function Header({
  facilities,
  user,
  onMenuClick,
  menuOpen,
}: {
  facilities: Facility[];
  user: UserIdentity;
  onMenuClick: () => void;
  menuOpen: boolean;
}) {
  return (
    <header className="sticky top-0 z-20 flex h-16 items-center gap-3 border-b border-border bg-background/90 px-4 backdrop-blur sm:px-6">
      <button
        type="button"
        onClick={onMenuClick}
        aria-label="Open navigation"
        aria-controls="app-sidebar"
        aria-expanded={menuOpen}
        className="-ml-1 rounded-md p-2 text-muted-foreground outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50 lg:hidden"
      >
        <MenuIcon className="size-5" />
      </button>

      {/* The selector reads the URL (?facility=), which needs a Suspense boundary. */}
      <Suspense fallback={<div aria-hidden className="h-9 w-44 rounded-lg border border-border bg-card" />}>
        <FacilitySelector facilities={facilities} />
      </Suspense>

      <div className="ml-auto flex items-center gap-2">
        <NotificationsMenu />
        <UserMenu user={user} />
      </div>
    </header>
  );
}

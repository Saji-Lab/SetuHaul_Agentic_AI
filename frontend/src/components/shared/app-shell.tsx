"use client";

import { Suspense, useState } from "react";
import type { Facility, UserIdentity } from "@/types/operations";
import { Header } from "./header";
import { Sidebar } from "./sidebar";

export function AppShell({
  facilities,
  user,
  children,
}: {
  facilities: Facility[];
  user: UserIdentity;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="min-h-screen">
      {/* usePathname() is runtime data on dynamic routes, so the sidebar must sit in Suspense. */}
      <Suspense
        fallback={<aside aria-hidden className="fixed inset-y-0 left-0 hidden w-64 border-r border-sidebar-border bg-sidebar lg:block" />}
      >
        <Sidebar open={open} onClose={() => setOpen(false)} />
      </Suspense>
      <div className="flex min-h-screen flex-col lg:pl-64">
        <Header
          facilities={facilities}
          user={user}
          menuOpen={open}
          onMenuClick={() => setOpen(true)}
        />
        <main className="mx-auto w-full max-w-[1400px] flex-1 px-4 py-6 sm:px-6">
          {children}
        </main>
      </div>
    </div>
  );
}

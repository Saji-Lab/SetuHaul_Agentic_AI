"use client";

import { useEffect, useSyncExternalStore } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Bot, Home, LogOut, Package, TriangleAlert, type LucideIcon } from "lucide-react";
import type { DriverProfile } from "@/types/driver";
import { driverSession, useDriverSession, useSessionReady } from "@/lib/driver-session";
import { cognitoConfigured, getAccessToken, signOut as cognitoSignOut } from "@/lib/api/cognito-auth";
import { cn } from "@/lib/utils";
import { BrandLogo } from "@/components/shared/brand-logo";

const navItems: { label: string; href: string; icon: LucideIcon }[] = [
  { label: "Home", href: "/driver/dashboard", icon: Home },
  { label: "Shipments", href: "/driver/shipments", icon: Package },
  { label: "Exceptions", href: "/driver/exceptions", icon: TriangleAlert },
  { label: "AI Chat", href: "/driver/chat", icon: Bot },
];

const isActive = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);

/**
 * Driver layout: top bar on every size, bottom tab bar on phones, inline tabs on larger screens.
 * Pages render only after the mock session is confirmed; otherwise the driver is sent to the login page.
 */
export function DriverShell({ profile, children }: { profile: DriverProfile; children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const ready = useSessionReady();
  const demo = useDriverSession();
  const live = cognitoConfigured();
  // Live mode: the single Cognito session (shared with /driver/chat) is the only sign-in; no demo identity.
  const liveSignedIn = useSyncExternalStore(() => () => {}, () => getAccessToken() !== null, () => false);
  const signedIn = live ? liveSignedIn : demo.signedIn;

  useEffect(() => {
    if (ready && !signedIn) router.replace("/driver/login");
  }, [ready, signedIn, router]);

  const signOut = () => {
    if (live) cognitoSignOut();
    else driverSession.signOut();
    router.replace("/driver/login");
  };

  return (
    <div className="flex min-h-screen flex-col bg-muted/40">
      <header className="sticky top-0 z-30 border-b border-border bg-card/95 backdrop-blur">
        <div className="mx-auto flex h-14 w-full max-w-5xl items-center justify-between gap-3 px-4">
          <BrandLogo href="/driver/dashboard" label="Driver" />
          <nav aria-label="Driver" className="hidden items-center gap-1 md:flex">
            {navItems.map(({ label, href, icon: Icon }) => {
              const active = isActive(pathname, href);
              return (
                <Link
                  key={href}
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm font-semibold outline-none focus-visible:ring-3 focus-visible:ring-ring/50",
                    active ? "bg-accent text-accent-foreground" : "text-muted-foreground hover:bg-muted hover:text-foreground",
                  )}
                >
                  <Icon className="size-4" aria-hidden /> {label}
                </Link>
              );
            })}
          </nav>
          <div className="flex items-center gap-2">
            <span className="hidden text-right text-xs leading-tight sm:block">
              {live ? (
                <span className="font-semibold">Signed in</span>
              ) : (
                <>
                  <span className="block font-semibold">{profile.name}</span>
                  <span className="text-muted-foreground">{profile.id} · demo identity</span>
                </>
              )}
            </span>
            <button
              type="button"
              onClick={signOut}
              className="flex min-h-10 items-center gap-1.5 rounded-lg border border-border px-3 text-sm font-semibold outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              <LogOut className="size-4" aria-hidden /> Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pb-28 pt-5 md:pb-10">
        {ready && signedIn ? (
          children
        ) : (
          <div role="status" aria-busy="true" className="space-y-4">
            <p className="text-sm text-muted-foreground">{ready ? "Redirecting to sign-in…" : "Loading your demo session…"}</p>
            <div className="h-28 animate-pulse rounded-2xl bg-muted" />
            <div className="h-28 animate-pulse rounded-2xl bg-muted" />
          </div>
        )}
      </main>

      <nav aria-label="Driver tabs" className="fixed inset-x-0 bottom-0 z-30 border-t border-border bg-card md:hidden">
        <ul className="mx-auto grid max-w-md grid-cols-4">
          {navItems.map(({ label, href, icon: Icon }) => {
            const active = isActive(pathname, href);
            return (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-semibold outline-none focus-visible:bg-muted",
                    active ? "text-primary" : "text-muted-foreground",
                  )}
                >
                  <Icon className={cn("size-6", active && "text-sidebar-primary")} aria-hidden />
                  {label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}

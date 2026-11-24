import Link from "next/link";
import { cn } from "@/lib/utils";

/** SetuHaul wordmark for experiences other than the Operations Control Tower. */
export function BrandLogo({ href, label, className }: { href: string; label?: string; className?: string }) {
  return (
    <Link
      href={href}
      className={cn("flex items-center gap-2.5 rounded-md outline-none focus-visible:ring-3 focus-visible:ring-ring/50", className)}
    >
      <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
        <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
          <path d="M3 17c3-8 15-8 18 0" />
          <path d="M7 17v-3M12 17v-5M17 17v-3" />
        </svg>
      </span>
      <span className="text-[17px] font-semibold tracking-tight text-foreground">
        Setu<span className="text-sidebar-primary">Haul</span>
      </span>
      {label && (
        <span className="rounded-md bg-accent px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-accent-foreground">
          {label}
        </span>
      )}
    </Link>
  );
}

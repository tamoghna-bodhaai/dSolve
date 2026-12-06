"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { ThemeToggle } from "@/components/ThemeToggle";

const NAV = [
  { href: "/admin", label: "Overview" },
  { href: "/admin/students", label: "Students" },
  { href: "/admin/solves", label: "Solves" },
  { href: "/admin/usage", label: "Usage" },
  { href: "/admin/settings", label: "Settings" },
  { href: "/admin/audit", label: "Audit log" },
];

/** The admin frame: a wide page, a tab rail, and nothing from the student app's chrome. */
export function AdminShell({ children }: { children: ReactNode }) {
  const path = usePathname();
  if (path === "/admin/login") return <>{children}</>;

  const active = (href: string) => (href === "/admin" ? path === "/admin" : path.startsWith(href));

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-1 flex-col px-4 pb-16 pt-5 sm:px-6">
      <header className="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-rule pb-3">
        <div className="flex items-center gap-3">
          <Link href="/admin" className="font-sans text-lg font-semibold tracking-tight text-ink hover:opacity-80">
            <span className="font-mono font-normal text-work">d</span>Solve
          </Link>
          <span className="rounded-full border border-mark px-2 py-0.5 font-mono text-[0.625rem] uppercase tracking-wider text-mark">
            Admin
          </span>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              void fetch("/api/admin/auth/logout", { method: "POST" }).finally(() =>
                // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full reload clears admin state
                window.location.assign("/admin/login"),
              );
            }}
            className="rounded-md border border-rule px-2.5 py-1.5 font-sans text-xs font-medium text-ink-2 hover:border-mark hover:text-mark"
          >
            Sign out
          </button>
          <ThemeToggle />
        </div>
        <nav className="scroll-x -mb-3 flex w-full gap-1 overflow-x-auto" aria-label="Admin sections">
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              aria-current={active(n.href) ? "page" : undefined}
              className={`whitespace-nowrap border-b-2 px-3 py-2 font-sans text-sm transition-colors ${
                active(n.href) ? "border-work font-medium text-ink" : "border-transparent text-ink-2 hover:text-ink"
              }`}
            >
              {n.label}
            </Link>
          ))}
        </nav>
      </header>
      <main className="flex-1">{children}</main>
    </div>
  );
}

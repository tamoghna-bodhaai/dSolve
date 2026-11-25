import Link from "next/link";
import type { ReactNode } from "react";
import { BrandLockup } from "./Logo";
import { AccountChip } from "./AccountChip";
import { ThemeToggle } from "./ThemeToggle";

/**
 * The same header on every page: wordmark, a slot for the page's own action,
 * saved solutions, theme. Shared so the three routes cannot drift apart.
 */
export function AppHeader({
  action,
  savedHref = "/history",
  savedLabel = "Saved",
  account = true,
  homeHref = "/solve",
}: {
  action?: ReactNode;
  savedHref?: string | null;
  savedLabel?: string;
  /** False on pages without a student session (sign-in, admin). */
  account?: boolean;
  /** Where the wordmark goes: the solver inside the app, the landing page outside it. */
  homeHref?: string;
}) {
  return (
    <header className="mb-8 flex items-center justify-between gap-3">
      <BrandLockup href={homeHref} />

      <nav className="flex items-center gap-2">
        {action}
        {savedHref ? (
          <Link
            href={savedHref}
            className="rounded-md border border-rule px-2.5 py-1.5 font-sans text-sm font-medium text-ink-2 hover:border-work hover:text-work"
          >
            {savedLabel}
          </Link>
        ) : null}
        {account ? (
          <>
            <Link href="/account" className="rounded-md border border-rule px-2.5 py-1.5 font-sans text-sm font-medium text-ink-2 hover:border-work hover:text-work" aria-label="Account settings"><span className="sm:hidden" aria-hidden>⚙</span><span className="hidden sm:inline">Settings</span></Link>
            <AccountChip />
          </>
        ) : null}
        <ThemeToggle />
      </nav>
    </header>
  );
}

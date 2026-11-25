import Link from "next/link";
import type { ReactNode } from "react";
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
      <Link
        href={homeHref}
        className="font-sans text-xl font-semibold tracking-tight text-ink hover:opacity-80"
      >
        {/* The operator 'd', borrowed from d/dx — the subject's own notation. */}
        <span className="font-mono font-normal text-work">d</span>Solve
      </Link>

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
        {account ? <AccountChip /> : null}
        <ThemeToggle />
      </nav>
    </header>
  );
}

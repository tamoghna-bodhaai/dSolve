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
}: {
  action?: ReactNode;
  savedHref?: string | null;
  savedLabel?: string;
  /** False on pages without a student session (sign-in, admin). */
  account?: boolean;
}) {
  return (
    <header className="mb-8 flex items-center justify-between gap-3">
      <Link
        href="/"
        className="font-sans text-xl font-semibold tracking-tight text-ink hover:opacity-80"
      >
        {/* The operator 'd', borrowed from d/dx — the subject's own notation. */}
        <span className="font-mono font-normal text-work">d</span>Solve
      </Link>

      <nav className="flex items-center gap-2">
        {action}
        {account ? (
          // A phone header has no room for this beside a page's own action.
          <Link
            href="/live"
            className={`items-center gap-1.5 rounded-md border border-work px-2.5 py-1.5 font-sans text-sm font-medium text-work hover:bg-work-soft ${
              action ? "hidden sm:inline-flex" : "inline-flex"
            }`}
          >
            <span aria-hidden className="h-1.5 w-1.5 rounded-full bg-work" />
            Live
          </Link>
        ) : null}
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

"use client";

import { useClerk, useUser } from "@clerk/nextjs";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { signOut, useAccount } from "@/lib/account";
import { displayName } from "@/lib/username";

/**
 * Balance in the header, with the account behind it. The number is the one
 * thing a student needs to see at a glance; email and sign-out sit one tap
 * away so they don't crowd a phone header.
 */
export function AccountChip() {
  const account = useAccount();
  const clerk = useClerk();
  const { user } = useUser();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent | KeyboardEvent) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", close);
    };
  }, [open]);

  if (!account) {
    return <span className="h-8 w-16 animate-pulse rounded-md border border-rule" aria-hidden />;
  }

  const low = account.credits <= Math.max(1, account.prices.solve * 2);

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={`${account.credits} credits. Account menu`}
        className={`flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 font-mono text-xs tabular-nums transition-colors ${
          low ? "border-mark text-mark" : "border-rule text-ink hover:border-work"
        }`}
      >
        <span aria-hidden className={`inline-block h-1.5 w-1.5 rounded-full ${low ? "bg-mark" : "bg-work"}`} />
        {account.credits}
        <span className="hidden font-sans text-[0.6875rem] text-ink-2 sm:inline">credits</span>
      </button>

      {open ? (
        <div
          role="menu"
          className="rise absolute right-0 top-full z-30 mt-2 w-64 rounded-lg border border-rule bg-card p-3 shadow-lg"
        >
          <p className="eyebrow mb-1">Signed in as</p>
          <p className="truncate font-sans text-sm font-medium text-ink">{displayName(account.email, user?.unsafeMetadata.displayName)}</p>
          <p className="truncate font-sans text-xs text-ink-2">{account.email}</p>

          <div className="my-3 border-t border-rule" />

          <p className="eyebrow mb-1.5">What things cost</p>
          <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 font-sans text-xs text-ink-2">
            <dt>Solve, per question</dt>
            <dd className="text-right font-mono text-ink">{account.prices.solve}</dd>
            <dt>Check my working</dt>
            <dd className="text-right font-mono text-ink">{account.prices.attempt}</dd>
            <dt>Practice, per 5 questions</dt>
            <dd className="text-right font-mono text-ink">{account.prices.practice}</dd>
            <dt>Ask a doubt</dt>
            <dd className="text-right font-mono text-ink">{account.prices.tutor || "free"}</dd>
          </dl>
          <p
            className={`mt-3 rounded-md px-2 py-1.5 font-sans text-xs ${low ? "bg-mark-soft text-ink" : "text-ink-2"}`}
          >
            {low ? "Running low. " : ""}More credits come from whoever set up your account.
          </p>

          <Link
            href="/account"
            role="menuitem"
            onClick={() => setOpen(false)}
            className="mt-3 block w-full rounded-md border border-rule px-2.5 py-1.5 text-center font-sans text-xs font-medium text-ink-2 hover:border-work hover:text-work"
          >
            Account and settings
          </Link>
          <button
            type="button"
            role="menuitem"
            onClick={() => void signOut(clerk.signOut)}
            className="mt-2 w-full rounded-md border border-rule px-2.5 py-1.5 font-sans text-xs font-medium text-ink-2 hover:border-mark hover:text-mark"
          >
            Sign out
          </button>
        </div>
      ) : null}
    </div>
  );
}

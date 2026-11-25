"use client";

import { useClerk, useUser } from "@clerk/nextjs";
import Link from "next/link";
import { useState, type FormEvent, type ReactNode } from "react";
import { setTryFirstPreference, signOut, useAccount } from "@/lib/account";
import type { ThemeChoice } from "@/lib/theme";
import { useThemeChoice } from "@/lib/use-theme";
import { displayName } from "@/lib/username";

const THEMES: { value: ThemeChoice; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "Match device" },
];

/**
 * Everything about the signed-in student on one page: name and email,
 * balance and prices, the two preferences they can change, and sign out.
 * Sign-in details (email, password, linked Google account) belong to Clerk,
 * so "Manage sign-in" opens Clerk's own profile rather than copying it.
 */
export function AccountSettings() {
  const account = useAccount();
  const clerk = useClerk();
  const { user } = useUser();
  const [theme, setTheme] = useThemeChoice();

  if (!account) {
    return (
      <div className="flex flex-col gap-4" aria-busy>
        <div className="h-16 w-2/3 animate-pulse rounded-lg bg-rule" />
        <div className="h-40 animate-pulse rounded-lg bg-rule" />
        <div className="h-40 animate-pulse rounded-lg bg-rule" />
      </div>
    );
  }

  const name = displayName(account.email, user?.unsafeMetadata.displayName);
  const low = account.credits <= Math.max(1, account.prices.solve * 2);

  return (
    <div className="rise flex flex-col gap-8">
      {/* Who */}
      <section className="flex items-center gap-4">
        <span
          aria-hidden
          className="grid h-14 w-14 shrink-0 place-items-center rounded-full border border-work bg-work-soft font-sans text-xl font-semibold text-work"
        >
          {name.charAt(0).toUpperCase()}
        </span>
        <div className="min-w-0">
          <h1 className="truncate font-sans text-2xl font-semibold tracking-tight text-ink">{name}</h1>
          <p className="truncate font-sans text-sm text-ink-2">{account.email}</p>
        </div>
      </section>

      <Card title="Profile">
        {user ? <NameForm key={user.id} name={name} user={user} /> : <p className="font-sans text-sm text-ink-2">Loading profile…</p>}
      </Card>

      {/* Credits */}
      <Card title="Credits">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className={`font-mono text-4xl tabular-nums ${low ? "text-mark" : "text-ink"}`}>{account.credits}</p>
            <p className="mt-1 font-sans text-sm text-ink-2">
              {low ? "Running low. " : ""}More credits come from whoever set up your account.
            </p>
          </div>
        </div>
        <dl className="mt-4 grid grid-cols-[1fr_auto] gap-x-4 gap-y-2 border-t border-rule pt-4 font-sans text-sm">
          <dt className="text-ink-2">Solve, per question</dt>
          <dd className="text-right font-mono text-ink">{account.prices.solve}</dd>
          <dt className="text-ink-2">Check my working</dt>
          <dd className="text-right font-mono text-ink">{account.prices.attempt}</dd>
          <dt className="text-ink-2">Practice, per 5 questions</dt>
          <dd className="text-right font-mono text-ink">{account.prices.practice}</dd>
          <dt className="text-ink-2">Ask a doubt</dt>
          <dd className="text-right font-mono text-ink">{account.prices.tutor || "Free"}</dd>
        </dl>
      </Card>

      {/* Preferences */}
      <Card title="Preferences">
        <Row
          label="Try it first"
          hint="Start every new question with the solution hidden, so you can attempt it on paper first."
        >
          <button
            type="button"
            role="switch"
            aria-checked={account.tryFirst}
            aria-label="Try it first by default"
            onClick={() => void setTryFirstPreference(!account.tryFirst)}
            className={`relative h-6 w-11 shrink-0 rounded-full border transition-colors ${
              account.tryFirst ? "border-work bg-work" : "border-rule-strong bg-rule"
            }`}
          >
            <span
              className={`absolute top-0.5 h-[1.125rem] w-[1.125rem] rounded-full bg-card shadow transition-transform ${
                account.tryFirst ? "translate-x-[1.3rem]" : "translate-x-0.5"
              }`}
            />
          </button>
        </Row>

        <Row label="Appearance" hint="Saved on this device.">
          <div role="radiogroup" aria-label="Appearance" className="flex shrink-0 rounded-md border border-rule p-0.5">
            {THEMES.map((t) => (
              <button
                key={t.value}
                type="button"
                role="radio"
                aria-checked={theme === t.value}
                onClick={() => setTheme(t.value)}
                className={`rounded px-2.5 py-1 font-sans text-xs font-medium transition-colors ${
                  theme === t.value ? "bg-ink text-paper" : "text-ink-2 hover:text-work"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>
        </Row>

        <Row label="Saved solutions" hint="Everything you've solved, with its doubts and practice.">
          <Link
            href="/history"
            className="shrink-0 rounded-md border border-rule px-2.5 py-1.5 font-sans text-xs font-medium text-ink-2 hover:border-work hover:text-work"
          >
            Open
          </Link>
        </Row>
      </Card>

      {/* Account */}
      <Card title="Account">
        <Row label="Sign-in and security" hint="Change your email, password or linked accounts.">
          <button
            type="button"
            onClick={() => clerk.openUserProfile()}
            className="shrink-0 rounded-md border border-rule px-2.5 py-1.5 font-sans text-xs font-medium text-ink-2 hover:border-work hover:text-work"
          >
            Manage
          </button>
        </Row>
        <Row label="Sign out" hint="You'll need to sign in again to see your solutions.">
          <button
            type="button"
            onClick={() => void signOut(clerk.signOut)}
            className="shrink-0 rounded-md border border-mark px-3 py-1.5 font-sans text-xs font-medium text-mark hover:bg-mark-soft"
          >
            Sign out
          </button>
        </Row>
      </Card>
    </div>
  );
}

function NameForm({ name, user }: { name: string; user: ReturnType<typeof useUser>["user"] }) {
  const [value, setValue] = useState(name);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = value.trim();
    if (!next || !user) return;
    setSaving(true);
    setMessage("");
    try {
      await user.updateMetadata({ unsafeMetadata: { displayName: next } });
      setMessage("Name saved.");
    } catch {
      setMessage("Could not save your name. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={save} className="flex flex-col gap-3">
      <div>
        <label htmlFor="display-name" className="font-sans text-sm font-medium text-ink">Display name</label>
        <p className="mt-0.5 font-sans text-xs text-ink-2">This is how your name appears in dSolve.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <input id="display-name" value={value} onChange={(event) => { setValue(event.target.value); setMessage(""); }} required maxLength={80}
          className="min-w-0 flex-1 rounded-md border border-rule bg-paper px-3 py-2 font-sans text-sm text-ink outline-none focus:border-work" />
        <button type="submit" disabled={saving || !user || !value.trim() || value.trim() === name}
          className="rounded-md bg-ink px-4 py-2 font-sans text-sm font-medium text-paper disabled:opacity-50">
          {saving ? "Saving…" : "Save name"}
        </button>
      </div>
      <p role="status" className="font-sans text-xs text-ink-2">{message}</p>
    </form>
  );
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2 className="eyebrow mb-2">{title}</h2>
      <div className="rounded-lg border border-rule bg-card p-4 sm:p-5">{children}</div>
    </section>
  );
}

function Row({ label, hint, children }: { label: string; hint: string; children: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 border-b border-rule py-3 first:pt-0 last:border-b-0 last:pb-0">
      <div className="min-w-0">
        <p className="font-sans text-sm font-medium text-ink">{label}</p>
        <p className="mt-0.5 font-sans text-xs text-ink-2">{hint}</p>
      </div>
      {children}
    </div>
  );
}

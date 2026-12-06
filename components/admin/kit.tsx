"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";

/**
 * Small shared pieces for the admin panel: a fetch hook that sends a signed
 * out admin back to the door, formatters, and the dense table/stat styling.
 * Same tokens as the student app; tighter type, more on screen.
 */

export class AdminFetchError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly body: Record<string, unknown> | null,
  ) {
    super(message);
  }
}

export async function adminFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, { ...init, headers: { "content-type": "application/json", ...init?.headers } });
  if (res.status === 401) {
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- full reload to the door
    window.location.assign(`/admin/login?next=${encodeURIComponent(location.pathname + location.search)}`);
    throw new AdminFetchError("Signed out", 401, null);
  }
  const body = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok) throw new AdminFetchError(String(body?.error ?? `Request failed (${res.status})`), res.status, body);
  return body as T;
}

/** Loads `url`, optionally re-polling every `pollMs` while the tab is visible. */
export function useAdmin<T>(url: string | null, pollMs = 0) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const urlRef = useRef(url);
  useEffect(() => {
    urlRef.current = url;
  }, [url]);

  const reload = useCallback(async () => {
    const u = urlRef.current;
    if (!u) return;
    try {
      const d = await adminFetch<T>(u);
      if (urlRef.current === u) {
        setData(d);
        setError(null);
      }
    } catch (e) {
      if (urlRef.current === u) setError(e instanceof Error ? e.message : "Failed to load.");
    } finally {
      if (urlRef.current === u) setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Mark loading and refetch whenever the URL (and so the filter) changes.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- loading flag mirrors the fetch this effect starts
    setLoading(true);
    void reload();
    if (!pollMs) return;
    const id = setInterval(() => {
      if (document.visibilityState === "visible") void reload();
    }, pollMs);
    return () => clearInterval(id);
  }, [url, pollMs, reload]);

  return { data, error, loading, reload, setData };
}

/* ---------------------------------------------------------------- format */

export const usd = (n: number | null | undefined, digits = 4) =>
  n == null ? "—" : `$${Number(n).toFixed(n !== 0 && Math.abs(n) < 0.01 ? digits : 2)}`;

export const secs = (ms: number | null | undefined) =>
  ms == null ? "—" : ms < 1000 ? `${Math.round(ms)} ms` : `${(ms / 1000).toFixed(1)} s`;

export function ago(at: string | number | Date | null | undefined): string {
  if (!at) return "never";
  const t = new Date(at).getTime();
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  if (s < 86_400) return `${Math.round(s / 3600)}h ago`;
  if (s < 30 * 86_400) return `${Math.round(s / 86_400)}d ago`;
  return new Date(t).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export const when = (at: string | number | Date | null | undefined) =>
  at
    ? new Date(at).toLocaleString(undefined, { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" })
    : "—";

export const pct = (n: number, d: number) => (d ? `${Math.round((100 * n) / d)}%` : "—");

/* ---------------------------------------------------------------- pieces */

export function PageTitle({ title, sub, action }: { title: string; sub?: ReactNode; action?: ReactNode }) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="font-sans text-xl font-semibold tracking-tight text-ink">{title}</h1>
        {sub ? <p className="mt-1 font-sans text-sm text-ink-2">{sub}</p> : null}
      </div>
      {action}
    </div>
  );
}

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "mark" | "work" }) {
  return (
    <div className="rounded-lg border border-rule bg-card px-3.5 py-3">
      <p className="eyebrow">{label}</p>
      <p
        className={`mt-1 font-mono text-2xl tabular-nums ${tone === "mark" ? "text-mark" : tone === "work" ? "text-work" : "text-ink"}`}
      >
        {value}
      </p>
      {sub ? <p className="mt-0.5 font-sans text-xs text-ink-2">{sub}</p> : null}
    </div>
  );
}

export function Section({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="mb-8">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 className="eyebrow">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export function Table({ head, children, empty }: { head: ReactNode[]; children: ReactNode; empty?: string }) {
  const hasRows = Array.isArray(children) ? children.length > 0 : !!children;
  return (
    <div className="scroll-x overflow-x-auto rounded-lg border border-rule bg-card">
      <table className="w-full border-collapse font-sans text-[0.8125rem]">
        <thead>
          <tr className="border-b border-rule text-left">
            {head.map((h, i) => (
              <th key={i} className="whitespace-nowrap px-3 py-2 font-mono text-[0.625rem] font-normal uppercase tracking-wider text-ink-2">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-rule">{children}</tbody>
      </table>
      {!hasRows ? <p className="px-3 py-6 text-center font-sans text-sm text-ink-2">{empty ?? "Nothing yet."}</p> : null}
    </div>
  );
}

export const td = "px-3 py-2 align-top text-ink";
export const tdNum = "px-3 py-2 align-top text-right font-mono tabular-nums text-ink";

export function Badge({ children, tone = "plain" }: { children: ReactNode; tone?: "plain" | "mark" | "work" | "ok" }) {
  const cls =
    tone === "mark"
      ? "border-mark text-mark"
      : tone === "work"
        ? "border-work text-work"
        : tone === "ok"
          ? "border-work bg-work-soft text-work"
          : "border-rule text-ink-2";
  return (
    <span className={`inline-flex items-center rounded-full border px-2 py-0.5 font-mono text-[0.625rem] uppercase tracking-wider ${cls}`}>
      {children}
    </span>
  );
}

export function ErrorNote({ error, retry }: { error: string | null; retry?: () => void }) {
  if (!error) return null;
  return (
    <div className="mb-4 flex items-center justify-between gap-3 rounded-lg border border-mark bg-mark-soft px-3 py-2 font-sans text-sm text-ink">
      <span>{error}</span>
      {retry ? (
        <button type="button" onClick={retry} className="font-medium text-work hover:underline">
          Retry
        </button>
      ) : null}
    </div>
  );
}

export const inputCls =
  "rounded-md border border-rule bg-card px-2.5 py-1.5 font-sans text-sm text-ink placeholder:text-ink-2 focus:border-work focus:outline-none";
export const btnCls =
  "rounded-md bg-ink px-3 py-1.5 font-sans text-sm font-medium text-paper hover:opacity-90 disabled:opacity-40";
export const btnGhostCls =
  "rounded-md border border-rule px-2.5 py-1.5 font-sans text-xs font-medium text-ink-2 hover:border-work hover:text-work disabled:opacity-40";
export const btnDangerCls =
  "rounded-md border border-rule px-2.5 py-1.5 font-sans text-xs font-medium text-ink-2 hover:border-mark hover:text-mark disabled:opacity-40";

/** A copyable one-time secret: the student's access code. */
export function CodeReveal({ email, code, onClose }: { email: string; code: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const text = `dSolve sign-in\nEmail: ${email}\nCode: ${code}`;
  return (
    <div className="rise rounded-lg border-2 border-work bg-work-soft p-4">
      <p className="eyebrow mb-2 text-work">Access code — shown once</p>
      <div className="flex flex-wrap items-center gap-4">
        <span className="font-mono text-4xl tracking-[0.3em] text-ink tabular-nums">{code}</span>
        <div className="min-w-0 font-sans text-sm text-ink">
          <p className="truncate">{email}</p>
          <p className="text-xs text-ink-2">Give this to the student now. It can&apos;t be shown again — only reset.</p>
        </div>
      </div>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          className={btnCls}
          onClick={() => {
            void navigator.clipboard?.writeText(text).then(() => setCopied(true));
          }}
        >
          {copied ? "Copied" : "Copy sign-in details"}
        </button>
        <button type="button" className={btnGhostCls} onClick={onClose}>
          Done
        </button>
      </div>
    </div>
  );
}

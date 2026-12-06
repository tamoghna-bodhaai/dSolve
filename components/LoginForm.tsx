"use client";

import { useRef, useState } from "react";

/**
 * Sign-in for both doors. Students get five digit boxes: they type a code
 * their admin read out or wrote down, so each box should feel like a slot to
 * fill, accept a paste of the whole code, and submit on the fifth digit. The
 * admin gets a plain masked field for a long code.
 */
export function LoginForm({ mode }: { mode: "student" | "admin" }) {
  const [email, setEmail] = useState("");
  const [digits, setDigits] = useState(["", "", "", "", ""]);
  const [adminCode, setAdminCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const boxes = useRef<(HTMLInputElement | null)[]>([]);

  const code = mode === "student" ? digits.join("") : adminCode;
  const ready = /\S+@\S+\.\S+/.test(email) && (mode === "student" ? /^\d{5}$/.test(code) : code.length > 0);

  const submit = async (override?: string) => {
    const c = override ?? code;
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(mode === "student" ? "/api/auth/login" : "/api/admin/auth/login", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, code: c }),
      });
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setError(body.error ?? "Couldn't sign in. Try again.");
        if (mode === "student") {
          setDigits(["", "", "", "", ""]);
          boxes.current[0]?.focus();
        }
        return;
      }
      const next = new URLSearchParams(location.search).get("next");
      const home = mode === "student" ? "/" : "/admin";
      // Only same-site paths: never bounce a fresh session to another origin.
      // A full load, not router.push: every client store starts clean for the new session.
      window.location.assign(next && next.startsWith("/") && !next.startsWith("//") ? next : home);
    } catch {
      setError("Couldn't reach the server. Check your connection.");
    } finally {
      setBusy(false);
    }
  };

  const setDigit = (i: number, raw: string) => {
    const only = raw.replace(/\D/g, "");
    if (only.length > 1) {
      // A paste (or SMS autofill) of the whole code.
      const next = only.slice(0, 5).padEnd(5, " ").split("").map((d) => d.trim());
      setDigits(next);
      const filled = next.join("");
      boxes.current[Math.min(filled.length, 4)]?.focus();
      if (filled.length === 5 && /\S+@\S+\.\S+/.test(email)) void submit(filled);
      return;
    }
    const next = [...digits];
    next[i] = only;
    setDigits(next);
    if (only && i < 4) boxes.current[i + 1]?.focus();
    const filled = next.join("");
    if (only && filled.length === 5 && /\S+@\S+\.\S+/.test(email)) void submit(filled);
  };

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (ready) void submit();
      }}
      className="flex w-full flex-col gap-5"
    >
      <label className="flex flex-col gap-1.5">
        <span className="eyebrow">Email</span>
        <input
          type="email"
          inputMode="email"
          autoComplete={mode === "student" ? "email" : "username"}
          autoFocus
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@school.in"
          className="rounded-lg border border-rule bg-card px-3 py-2.5 font-sans text-base text-ink placeholder:text-ink-2 focus:border-work focus:outline-none"
        />
      </label>

      {mode === "student" ? (
        <fieldset className="flex flex-col gap-1.5">
          <legend className="eyebrow mb-1.5">Access code</legend>
          <div className="flex gap-2" onPaste={(e) => {
            const text = e.clipboardData.getData("text");
            if (/\d{2,}/.test(text)) {
              e.preventDefault();
              setDigit(0, text);
            }
          }}>
            {digits.map((d, i) => (
              <input
                key={i}
                ref={(el) => {
                  boxes.current[i] = el;
                }}
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete={i === 0 ? "one-time-code" : "off"}
                maxLength={i === 0 ? 5 : 1}
                aria-label={`Digit ${i + 1} of 5`}
                value={d}
                onChange={(e) => setDigit(i, e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Backspace" && !digits[i] && i > 0) boxes.current[i - 1]?.focus();
                  if (e.key === "ArrowLeft" && i > 0) boxes.current[i - 1]?.focus();
                  if (e.key === "ArrowRight" && i < 4) boxes.current[i + 1]?.focus();
                }}
                onFocus={(e) => e.target.select()}
                className={`h-14 w-full min-w-0 rounded-lg border bg-card text-center font-mono text-2xl tabular-nums text-ink focus:border-work focus:outline-none ${
                  error ? "border-mark" : "border-rule"
                }`}
              />
            ))}
          </div>
          <p className="font-sans text-xs text-ink-2">The 5-digit code your teacher or admin gave you.</p>
        </fieldset>
      ) : (
        <label className="flex flex-col gap-1.5">
          <span className="eyebrow">Admin code</span>
          <input
            type="password"
            autoComplete="current-password"
            required
            value={adminCode}
            onChange={(e) => setAdminCode(e.target.value)}
            className="rounded-lg border border-rule bg-card px-3 py-2.5 font-mono text-base text-ink focus:border-work focus:outline-none"
          />
        </label>
      )}

      {error ? (
        <p role="alert" className="rise rounded-lg border border-mark bg-mark-soft px-3 py-2 font-sans text-sm text-ink">
          {error}
        </p>
      ) : null}

      <button
        type="submit"
        disabled={!ready || busy}
        className="rounded-lg bg-ink px-4 py-3 font-sans text-sm font-medium text-paper transition-opacity hover:opacity-90 disabled:opacity-40"
      >
        {busy ? "Signing in…" : "Sign in"}
      </button>
    </form>
  );
}

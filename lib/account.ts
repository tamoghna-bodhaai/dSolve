"use client";

import { useEffect, useSyncExternalStore } from "react";
import { identifyUser, resetAnalytics, trackClient } from "./analytics-client";
import type { Prices } from "./credits";

/**
 * The signed-in student, as the browser knows it: email, balance and prices.
 *
 * One tiny store shared by every component, fed by `/api/auth/me` and kept
 * current by the `credits` events the solve and study streams emit — so the
 * header chip ticks down the moment a charge lands, with no refetch.
 */

export interface Account {
  /** The local users.id; also the analytics distinct id. */
  id: string;
  email: string;
  credits: number;
  prices: Prices;
  maxQuestions: number;
  tryFirst: boolean;
}

let current: Account | null = null;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();

const emit = () => listeners.forEach((l) => l());

export function setAccount(a: Account | null) {
  current = a;
  emit();
}

export function setBalance(credits: number) {
  if (!current) return;
  current = { ...current, credits };
  emit();
}

export function refreshAccount(): Promise<void> {
  loading = (async () => {
    try {
      const res = await fetch("/api/auth/me", { cache: "no-store" });
      if (res.status === 401) {
        redirectToLogin();
        return;
      }
      if (res.ok) {
        const a = (await res.json()) as Account;
        setAccount(a);
        identifyUser(a.id, a.email);
      }
    } catch {
      /* offline: keep what we had */
    }
  })();
  return loading;
}

export function redirectToLogin() {
  if (typeof window === "undefined" || location.pathname.startsWith("/sign-in")) return;
  // A full load rather than router navigation: this runs outside React, and
  // the signed-out page should start with no stale client state.
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- deliberate full reload
  window.location.assign(`/sign-in?redirect_url=${encodeURIComponent(location.pathname + location.search)}`);
}

export async function setTryFirstPreference(tryFirst: boolean) {
  if (current) setAccount({ ...current, tryFirst });
  trackClient("try_first_toggled", { on: tryFirst });
  await fetch("/api/auth/me", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ tryFirst }) }).catch(() => {});
}

/**
 * Ends the Clerk session. Takes Clerk's own `signOut` (from `useClerk()`)
 * because this module lives outside React. Clerk then navigates to `/`.
 */
export async function signOut(clerkSignOut: (opts: { redirectUrl: string }) => Promise<unknown>) {
  setAccount(null);
  resetAnalytics();
  await clerkSignOut({ redirectUrl: "/" });
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

/** The account, loading it on first use. Null until it arrives. */
export function useAccount(): Account | null {
  const a = useSyncExternalStore(subscribe, () => current, () => null);
  useEffect(() => {
    if (!current && !loading) void refreshAccount();
  }, []);
  return a;
}

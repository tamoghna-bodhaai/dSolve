"use client";

import { LEGACY_KEY, parseLegacy, type SolveRecord } from "./history";
import * as store from "./store";

/**
 * What older versions of dSolve saved in this browser (IndexedDB, and before
 * that localStorage). Read once, offered for import into the account, then
 * cleared. Nothing new is ever written here.
 */

export async function listLocal(): Promise<SolveRecord[]> {
  if (!(await store.storageAvailable())) return [];
  const records = await store.listByAtDesc<SolveRecord>(0).catch(() => [] as SolveRecord[]);
  let legacy: SolveRecord[] = [];
  try {
    legacy = parseLegacy(localStorage.getItem(LEGACY_KEY));
  } catch {
    /* storage blocked */
  }
  const seen = new Set(records.map((r) => r.id));
  return [...records, ...legacy.filter((r) => !seen.has(r.id))];
}

export async function clearLocal(): Promise<void> {
  await store.clear().catch(() => {});
  try {
    localStorage.removeItem(LEGACY_KEY);
  } catch {
    /* nothing to clean up */
  }
}

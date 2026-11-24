"use client";

import { useEffect, useState } from "react";
import type { SolveRecord } from "@/lib/history";
import { clearLocal, listLocal } from "@/lib/local-history";

/**
 * Offers, once, to move solutions an older dSolve saved in this browser into
 * the account. Free, ids preserved (so a retry never duplicates), and the
 * local copy is only cleared after every batch landed.
 */
export function ImportBanner({ onImported }: { onImported: () => void }) {
  const [local, setLocal] = useState<SolveRecord[] | null>(null);
  const [state, setState] = useState<"idle" | "working" | "done" | "error">("idle");
  const [moved, setMoved] = useState(0);

  useEffect(() => {
    void listLocal().then(setLocal);
  }, []);

  if (!local || local.length === 0 || state === "done") {
    return state === "done" ? (
      <p className="rise mb-6 rounded-lg border border-work bg-work-soft p-3 font-sans text-sm text-ink">
        Moved {moved} solution{moved === 1 ? "" : "s"} into your account.
      </p>
    ) : null;
  }

  const run = async () => {
    setState("working");
    let done = 0;
    try {
      for (let i = 0; i < local.length; i += 20) {
        const batch = local.slice(i, i + 20);
        const res = await fetch("/api/solves/import", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ records: batch }),
        });
        if (!res.ok) throw new Error();
        done += batch.length;
        setMoved(done);
      }
      await clearLocal();
      setState("done");
      onImported();
    } catch {
      setState("error");
    }
  };

  return (
    <div className="rise mb-6 flex flex-col gap-3 rounded-lg border border-work bg-work-soft p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="font-sans text-sm text-ink">
        <p className="font-medium">
          {local.length} solution{local.length === 1 ? " is" : "s are"} saved only in this browser.
        </p>
        <p className="mt-0.5 text-ink-2">
          {state === "error"
            ? `Moved ${moved} before something went wrong. Try again — nothing is duplicated.`
            : "Move them into your account to see them on every device. It's free."}
        </p>
      </div>
      <button
        type="button"
        onClick={() => void run()}
        disabled={state === "working"}
        className="shrink-0 rounded-lg bg-work px-3.5 py-2 font-sans text-sm font-medium text-paper hover:opacity-90 disabled:opacity-50"
      >
        {state === "working" ? `Moving… ${moved}/${local.length}` : state === "error" ? "Try again" : "Move them"}
      </button>
    </div>
  );
}

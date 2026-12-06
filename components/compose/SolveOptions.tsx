"use client";

import { useAccount } from "@/lib/account";
import { MAX_INSTRUCTION, guessSelectedCount } from "@/lib/solve-input";

/**
 * The last screen before a solve: what to tell dSolve, whether to try it
 * first, and what it will cost. The cost sits next to the button that spends
 * it, so a credit never disappears by surprise.
 */
const CHIPS = [
  { label: "Only Q3, Q5 and Q7", text: "Only Q3, Q5 and Q7" },
  { label: "Just part (b)", text: "Just part (b)" },
  { label: "Skip the MCQs", text: "Skip the MCQs" },
  { label: "Explain in Hinglish", text: "Explain in Hinglish" },
  { label: "Use the shortest method", text: "Use the shortest method" },
];

export function SolveOptions({
  instruction,
  onInstruction,
  tryFirst,
  onTryFirst,
  onSubmit,
  disabled,
  busy,
  submitLabel = "Solve this",
  live = false,
}: {
  instruction: string;
  onInstruction: (v: string) => void;
  tryFirst: boolean;
  onTryFirst: (v: boolean) => void;
  onSubmit: () => void;
  disabled?: boolean;
  busy?: boolean;
  submitLabel?: string;
  live?: boolean;
}) {
  const account = useAccount();
  const price = account?.prices.solve ?? 1;
  const guess = guessSelectedCount(instruction);
  const est = guess ? Math.min(guess, account?.maxQuestions ?? 4) * price : null;
  const livePrice = live ? (account?.prices.live ?? 2) : 0;
  const short = account ? account.credits < price + livePrice : false;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="instruction" className="flex items-baseline justify-between gap-2">
          <span className="font-sans text-sm font-medium text-ink">
            Tell dSolve what to do <span className="font-normal text-ink-2">(optional)</span>
          </span>
          <span className="font-mono text-[0.6875rem] text-ink-2">
            {instruction.length}/{MAX_INSTRUCTION}
          </span>
        </label>
        <textarea
          id="instruction"
          value={instruction}
          onChange={(e) => onInstruction(e.target.value.slice(0, MAX_INSTRUCTION))}
          rows={2}
          placeholder="e.g. Only solve Q4, Q7 and Q9"
          className="resize-none rounded-lg border border-rule bg-card px-3 py-2 font-sans text-sm text-ink placeholder:text-ink-2 focus:border-work focus:outline-none"
        />
        <div className="scroll-x -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5">
          {CHIPS.map((c) => (
            <button
              key={c.label}
              type="button"
              onClick={() => onInstruction(instruction.trim() ? `${instruction.trim()}. ${c.text}` : c.text)}
              className="shrink-0 rounded-full border border-rule px-3 py-1 font-sans text-xs text-ink-2 hover:border-work hover:text-work"
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>

      {live ? null : <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-rule bg-card p-3 has-[:checked]:border-work has-[:checked]:bg-work-soft">
        <span className="relative mt-0.5 inline-flex h-5 w-9 shrink-0 items-center">
          <input
            type="checkbox"
            role="switch"
            checked={tryFirst}
            onChange={(e) => onTryFirst(e.target.checked)}
            className="peer sr-only"
          />
          <span className="absolute inset-0 rounded-full bg-rule-strong transition-colors peer-checked:bg-work peer-focus-visible:outline peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-work" />
          <span className="absolute left-0.5 h-4 w-4 rounded-full bg-card shadow transition-transform peer-checked:translate-x-4" />
        </span>
        <span className="font-sans text-sm">
          <span className="font-medium text-ink">Try it first</span>
          <span className="block text-xs text-ink-2">
            The solution stays locked until you upload a photo of your own working. You&apos;ll get told exactly where it went
            wrong{account ? ` (${account.prices.attempt} credit per check)` : ""}.
          </span>
        </span>
      </label>}

      <div className="flex flex-col gap-2">
        <button
          type="button"
          onClick={onSubmit}
          disabled={disabled || busy || short}
          className="w-full rounded-lg bg-ink px-4 py-3.5 font-sans text-base font-medium text-paper transition-opacity hover:opacity-90 disabled:opacity-40"
        >
          {busy ? "Starting…" : live ? "Start live session" : tryFirst ? "Lock it in & start" : submitLabel}
        </button>
        <p className={`text-center font-sans text-xs ${short ? "text-mark" : "text-ink-2"}`}>
          {short
            ? live
              ? `A live session needs ${price + livePrice} credits. Ask your admin for more.`
              : "You're out of credits. Ask your admin for more."
            : live
              ? `${price} credit per question, then ${livePrice} for the live session · ${account?.credits ?? "…"} left`
            : est
              ? `About ${est} credit${est === 1 ? "" : "s"} for ${guess} question${guess === 1 ? "" : "s"} · charged once dSolve has counted them · ${account?.credits ?? "…"} left`
              : `${price} credit per question found · nothing is charged if it fails · ${account?.credits ?? "…"} left`}
        </p>
      </div>
    </div>
  );
}

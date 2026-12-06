import { MathMarkdown } from "@/components/MathMarkdown";
import { type LiveView, markOf } from "@/lib/live-view";

/**
 * The student's own working on the derivation spine — the same rail a worked
 * solution hangs from, because this one is theirs. A wrong line is marked and
 * nothing more: finding out why is the part worth doing.
 */
export function LiveLines({ live }: { live: Pick<LiveView, "lines" | "wrong" | "unsure"> }) {
  return (
    <ol className="relative before:absolute before:bottom-3 before:left-[0.9375rem] before:top-3 before:w-px before:bg-rule-strong">
      {live.lines.map((l, i) => {
        const m = markOf(live, i);
        return (
          <li key={i} className="relative min-h-8 pb-3 pl-11 last:pb-0">
            <span
              role="img"
              aria-label={m === "ok" ? `Line ${i + 1}, fine` : m === "wrong" ? `Line ${i + 1}, has a mistake` : `Line ${i + 1}, not marked`}
              className={`absolute left-0 top-0 grid h-8 w-8 place-items-center rounded-full border font-mono text-xs ${
                m === "ok" ? "border-work bg-paper text-work" : m === "wrong" ? "border-mark bg-mark text-on-mark" : "border-rule bg-paper text-ink-2"
              }`}
            >
              {m === "ok" ? "✓" : m === "wrong" ? "✗" : i + 1}
            </span>
            <div className={m === "wrong" ? "rounded-md bg-mark-soft px-3 py-0.5" : ""}>
              <MathMarkdown className="text-ink">{l}</MathMarkdown>
            </div>
          </li>
        );
      })}
    </ol>
  );
}

import Link from "next/link";
import { LiveLines } from "./LiveLines";

/** A mistake caught on line 3: what Live does, shown rather than described. */
export const LIVE_EXAMPLE = {
  lines: ["$2x^2 - 7x + 3 = 0$", "$2x(x - 3) - 1(x - 3) = 0$", "$(2x + 1)(x - 3) = 0$"],
  wrong: 2,
  unsure: null,
};

/** The front door to dSolve Live on the home page. */
export function LivePromo() {
  return (
    <Link href="/live" className="group mb-8 grid items-center gap-5 rounded-xl border-2 border-work bg-card p-5 hover:bg-work-soft sm:grid-cols-2 sm:p-6">
      <span className="flex flex-col items-start">
        <span className="font-sans text-2xl font-semibold tracking-tight text-ink">dSolve Live</span>
        <span className="mt-1.5 font-sans text-sm text-ink">
          Work on paper with your camera watching. The moment a line goes wrong, you&apos;ll know which one.
        </span>
        <span className="mt-4 rounded-lg bg-work px-4 py-2.5 font-sans text-sm font-medium text-paper group-hover:opacity-90">Solve it with a tutor</span>
      </span>
      <span aria-hidden className="hidden sm:block">
        <LiveLines live={LIVE_EXAMPLE} />
      </span>
    </Link>
  );
}

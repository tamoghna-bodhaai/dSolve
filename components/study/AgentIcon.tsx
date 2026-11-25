/**
 * The tutor's avatar in "Ask a doubt": a large spark with a small companion.
 * While a reply is being thought through, the sparks breathe gently.
 */
export function AgentIcon({ thinking = false }: { thinking?: boolean }) {
  return (
    <span
      aria-hidden
      className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full border border-work/40 bg-work-soft text-work"
    >
      <svg viewBox="0 0 24 24" className={`h-4 w-4 ${thinking ? "agent-thinking" : ""}`} fill="currentColor">
        {/* Main four-point spark */}
        <path d="M10 3.5c.4 3.6 2.4 5.6 6 6-3.6.4-5.6 2.4-6 6-.4-3.6-2.4-5.6-6-6 3.6-.4 5.6-2.4 6-6Z" />
        {/* Companion spark */}
        <path
          className="agent-spark-small"
          d="M18 13.5c.2 1.8 1.2 2.8 3 3-1.8.2-2.8 1.2-3 3-.2-1.8-1.2-2.8-3-3 1.8-.2 2.8-1.2 3-3Z"
          opacity="0.75"
        />
      </svg>
    </span>
  );
}

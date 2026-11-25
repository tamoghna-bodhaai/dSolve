import Link from "next/link";

type LogoMarkProps = { className?: string };

/** dSolve mark: a "d" on a blue tile, with an orange full stop for "solved". */
export function LogoMark({ className }: LogoMarkProps) {
  return (
    <svg className={className} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <rect width="32" height="32" rx="8" fill="#1c6395" />
      <circle cx="14" cy="18.5" r="5.5" fill="none" stroke="#fff" strokeWidth="3" />
      <path d="M19.5 7v17" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
      <circle cx="24.5" cy="24" r="2" fill="#f08a24" />
    </svg>
  );
}

/** Bodha AI's orbit mark, drawn in currentColor with an orange nucleus. */
export function BodhaMark({ className }: LogoMarkProps) {
  return (
    <svg className={className} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <g fill="none" stroke="currentColor" strokeWidth="1.6">
        <ellipse cx="12" cy="12" rx="10" ry="4.2" transform="rotate(30 12 12)" />
        <ellipse cx="12" cy="12" rx="10" ry="4.2" transform="rotate(-30 12 12)" />
      </g>
      <circle cx="12" cy="12" r="2.4" fill="#f08a24" />
    </svg>
  );
}

/** "by Bodha AI" credit line for the parent company. */
export function ByBodha({ className = "" }: { className?: string }) {
  return (
    <span className={`inline-flex items-center gap-1 font-sans text-[0.625rem] leading-none text-ink-2 ${className}`}>
      by
      <BodhaMark className="h-[0.7rem] w-[0.7rem]" />
      <span className="font-semibold text-ink">Bodha AI</span>
    </span>
  );
}

/**
 * The app-wide lockup: mark, wordmark, and the parent-company credit beneath.
 * Used by every in-app header so they cannot drift apart.
 */
export function BrandLockup({ href, size = "md" }: { href: string; size?: "sm" | "md" }) {
  const mark = size === "sm" ? "h-7 w-7" : "h-8 w-8";
  const word = size === "sm" ? "text-lg" : "text-xl";
  return (
    <span className="flex items-center gap-2">
      <Link href={href} aria-label="dSolve home" className="shrink-0 hover:opacity-80">
        <LogoMark className={mark} />
      </Link>
      <span className="flex flex-col gap-0.5">
        <Link href={href} className={`font-sans ${word} font-semibold leading-none tracking-tight text-ink hover:opacity-80`}>
          {/* The operator 'd', borrowed from d/dx — the subject's own notation. */}
          <span className="font-mono font-normal text-work">d</span>Solve
        </Link>
        <ByBodha />
      </span>
    </span>
  );
}

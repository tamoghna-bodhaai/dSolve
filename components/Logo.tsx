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

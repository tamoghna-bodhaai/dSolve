/**
 * A thin indeterminate bar pinned to the top of the viewport while a solution
 * is being written. It stays visible however far the student has scrolled,
 * so a long stream never looks stalled.
 */
export function TopProgress({ active, label = "Working on the solution" }: { active: boolean; label?: string }) {
  if (!active) return null;
  return (
    <div role="progressbar" aria-label={label} aria-busy="true" className="top-progress">
      <span className="top-progress__bar" />
    </div>
  );
}

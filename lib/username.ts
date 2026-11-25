/**
 * A friendly name for a student, made from their email: the part before the
 * @, without any "+tag", split on the usual separators and capitalised.
 *
 *   tamoghna.das@school.in  → "Tamoghna Das"
 *   riya_s+jee@gmail.com    → "Riya S"
 *   student42@x.com         → "Student42"
 *
 * Falls back to the raw local part (or "there") when nothing readable is left.
 */
export function usernameFromEmail(email: string | null | undefined): string {
  const local = (email ?? "").trim().split("@")[0]?.split("+")[0] ?? "";
  const words = local
    .split(/[._\-]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase());
  return words.join(" ") || local || "there";
}

/** The first word of the username, for a short greeting. */
export const firstNameFromEmail = (email: string | null | undefined) => usernameFromEmail(email).split(" ")[0];

/** Prefer the student's chosen display name, falling back to their email. */
export function displayName(email: string | null | undefined, chosen: unknown): string {
  return typeof chosen === "string" && chosen.trim() ? chosen.trim() : usernameFromEmail(email);
}

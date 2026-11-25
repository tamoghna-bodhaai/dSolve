import { adjust } from "../../credits";
import { db } from "../../db";

/** A student row as the app would have it, optionally linked to a Clerk id. */
export async function makeStudent(email: string, credits = 0, opts: { clerkId?: string; note?: string; actor?: string } = {}) {
  const [u] = await db()<{ id: string }[]>`
    INSERT INTO users (email, clerk_id, credits, note) VALUES (${email}, ${opts.clerkId ?? null}, 0, ${opts.note ?? ""})
    RETURNING id`;
  if (credits > 0) await adjust(u.id, credits, "grant:initial", "", opts.actor ?? "admin");
  return { id: u.id, email };
}

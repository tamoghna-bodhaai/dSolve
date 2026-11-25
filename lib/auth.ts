import { auth } from "@clerk/nextjs/server";
import { track } from "./analytics";
import { type ClerkIdentity, clerkIdentity } from "./clerk";
import { cfgInt } from "./config";
import { db } from "./db";

/**
 * Who is calling, for every API route and server page.
 *
 * Clerk owns identity (sign-up, sign-in, Google, passwords, verification,
 * sessions). dSolve owns everything else about a student — credits, status,
 * history — in its own `users` table, linked by `clerk_id`.
 *
 * - `requireUser` resolves the Clerk session to a local users row, creating it
 *   on first use with the sign-up credit grant (see `ensureUser`). A paused
 *   student gets a 403 here no matter what Clerk says.
 * - `requireAdmin` admits a Clerk user whose publicMetadata.role is "admin".
 *
 * The signatures predate Clerk and are kept so the ~20 call sites don't change;
 * the `req` argument is unused because Clerk reads the request context itself.
 */

export class AuthError extends Error {
  constructor(
    readonly status: 401 | 403,
    message: string,
  ) {
    super(message);
    this.name = "AuthError";
  }
}

export interface Session {
  /** The Clerk user id. */
  id: string;
  role: "student" | "admin";
  /** The local users.id; null for the admin, who needs no student row. */
  userId: string | null;
  email: string;
}

export interface StudentSession extends Session {
  role: "student";
  userId: string;
}

export const normalizeEmail = (email: string) => email.trim().toLowerCase();

/* ---------------------------------------------------------------- students */

export interface LocalUser {
  id: string;
  email: string;
  status: "active" | "disabled";
}

/** Refresh `last_login_at` at most this often, so requests don't each write the row. */
const SEEN_EVERY_MS = 60 * 60_000;

/**
 * The local users row for a Clerk user, creating or linking it on first use.
 *
 * Creation is one transaction: INSERT … ON CONFLICT (email) links a row that
 * already has this verified email (made before Clerk, or by the webhook racing
 * us), and `xmax = 0` is true only for the request that actually inserted, so
 * concurrent first requests grant the sign-up credits exactly once.
 *
 * `identity` is injectable for tests; production asks Clerk.
 */
export async function ensureUser(
  clerkId: string,
  identity: (clerkId: string) => Promise<ClerkIdentity> = clerkIdentity,
): Promise<LocalUser> {
  const sql = db();
  const [found] = await sql<(LocalUser & { last_login_at: Date | null })[]>`
    SELECT id, email, status, last_login_at FROM users WHERE clerk_id = ${clerkId}`;
  if (found) {
    if (!found.last_login_at || Date.now() - found.last_login_at.getTime() > SEEN_EVERY_MS) {
      await sql`UPDATE users SET last_login_at = now() WHERE id = ${found.id}`;
    }
    return { id: found.id, email: found.email, status: found.status };
  }

  const { email } = await identity(clerkId);
  if (!email) throw new AuthError(403, "Verify your email address to continue.");
  return linkOrCreate(clerkId, email);
}

export async function linkOrCreate(clerkId: string, email: string): Promise<LocalUser> {
  const grant = Math.max(0, cfgInt("DSOLVE_DEFAULT_CREDITS"));
  const user = await db().begin(async (tx) => {
    const [row] = await tx<(LocalUser & { inserted: boolean })[]>`
      INSERT INTO users (email, clerk_id, credits, last_login_at)
      VALUES (${normalizeEmail(email)}, ${clerkId}, 0, now())
      ON CONFLICT (email) DO UPDATE SET clerk_id = EXCLUDED.clerk_id, last_login_at = now()
      RETURNING id, email, status, (xmax = 0) AS inserted`;
    if (row.inserted && grant > 0) {
      await tx`UPDATE users SET credits = ${grant} WHERE id = ${row.id}`;
      await tx`
        INSERT INTO credit_ledger (user_id, delta, balance_after, reason, actor)
        VALUES (${row.id}, ${grant}, ${grant}, 'grant:signup', 'system')`;
    }
    return { id: row.id, email: row.email, status: row.status, inserted: row.inserted };
  });
  if (user.inserted) track(user.id, "signed_up", { credits: grant });
  return { id: user.id, email: user.email, status: user.status };
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars -- kept for the existing call sites
export async function requireUser(_req?: Request): Promise<StudentSession> {
  const { userId: clerkId } = await auth();
  if (!clerkId) throw new AuthError(401, "Please sign in again.");
  const user = await ensureUser(clerkId);
  if (user.status !== "active") throw new AuthError(403, "This account is paused. Ask your admin.");
  return { id: clerkId, role: "student", userId: user.id, email: user.email };
}

/* ---------------------------------------------------------------- admin */

/*
 * The role is read from the session token when the Clerk instance is set up
 * to include it (Sessions → Customize session token:
 * {"metadata": "{{user.public_metadata}}"}), which turns non-admins away with
 * no API call. Admins — and every caller when the claim isn't configured — are
 * confirmed against Clerk's API, cached briefly, which also yields the email
 * the audit log records as the actor. Demoting an admin in Clerk takes effect
 * within ROLE_CACHE_MS.
 */
const ROLE_CACHE_MS = 60_000;
const g = globalThis as unknown as { __dsolveRoleCache?: Map<string, { at: number; identity: ClerkIdentity }> };
const roleCache = () => (g.__dsolveRoleCache ??= new Map());

async function cachedIdentity(clerkId: string): Promise<ClerkIdentity> {
  const hit = roleCache().get(clerkId);
  if (hit && Date.now() - hit.at < ROLE_CACHE_MS) return hit.identity;
  const identity = await clerkIdentity(clerkId);
  roleCache().set(clerkId, { at: Date.now(), identity });
  return identity;
}

/** The signed-in admin, or null. For server pages that must 404 instead of throwing. */
export async function adminSession(): Promise<Session | null> {
  const { userId: clerkId, sessionClaims } = await auth();
  if (!clerkId) return null;
  const metadata = sessionClaims?.metadata as { role?: unknown } | undefined;
  if (metadata && metadata.role !== "admin") return null;
  const identity = await cachedIdentity(clerkId);
  if (identity.role !== "admin" || !identity.email) return null;
  return { id: clerkId, role: "admin", userId: null, email: identity.email };
}

// eslint-disable-next-line @typescript-eslint/no-unused-vars -- kept for the existing call sites
export async function requireAdmin(_req?: Request): Promise<Session> {
  const s = await adminSession();
  if (!s) throw new AuthError(401, "Admin sign-in required.");
  return s;
}

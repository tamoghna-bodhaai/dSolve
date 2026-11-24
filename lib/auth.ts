import { createHash, randomBytes, randomInt, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { db } from "./db";

/**
 * Sign-in for students (email + 5-digit code, created by the admin) and for
 * the one admin (email + long code, both from env and never stored).
 *
 * A 5-digit code is only 100,000 guesses, so the lockout is load-bearing, not
 * a nicety: 5 misses locks the account for 15 minutes, and one IP gets 20
 * misses per 15 minutes across all emails. Both counters live in Postgres so
 * they hold across server instances and restarts. Every failure returns the
 * same message, so the form cannot be used to discover which emails exist.
 */

const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;

export const MAX_FAILS_PER_ACCOUNT = 5;
export const MAX_FAILS_PER_IP = 20;
export const LOCK_MS = 15 * 60_000;
export const STUDENT_SESSION_MS = 30 * 24 * 60 * 60_000;
export const ADMIN_SESSION_MS = 12 * 60 * 60_000;
export const MIN_ADMIN_CODE_LENGTH = 12;

export const STUDENT_COOKIE = "ds_session";
export const ADMIN_COOKIE = "ds_admin";

export const GENERIC_LOGIN_ERROR = "That email and code don't match.";

/* ---------------------------------------------------------------- codes */

export function generateCode(): string {
  return String(randomInt(0, 100_000)).padStart(5, "0");
}

export const isStudentCode = (code: string) => /^\d{5}$/.test(code);

export async function hashCode(code: string): Promise<string> {
  const salt = randomBytes(16);
  const key = await scrypt(code, salt, 32);
  return `scrypt$${salt.toString("base64")}$${key.toString("base64")}`;
}

export async function verifyCode(code: string, stored: string): Promise<boolean> {
  const [alg, saltB64, keyB64] = stored.split("$");
  if (alg !== "scrypt" || !saltB64 || !keyB64) return false;
  const expected = Buffer.from(keyB64, "base64");
  const actual = await scrypt(code, Buffer.from(saltB64, "base64"), expected.length);
  return timingSafeEqual(actual, expected);
}

/** Constant-time string compare that does not leak the length via early exit. */
function safeEqual(a: string, b: string): boolean {
  const ha = createHash("sha256").update(a).digest();
  const hb = createHash("sha256").update(b).digest();
  return timingSafeEqual(ha, hb) && a.length === b.length;
}

export const normalizeEmail = (email: string) => email.trim().toLowerCase();
export const isEmail = (email: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);

/* ---------------------------------------------------------------- admin env */

export function adminCredentials(): { email: string; code: string } | null {
  const email = normalizeEmail(process.env.DSOLVE_ADMIN_EMAIL ?? "");
  const code = (process.env.DSOLVE_ADMIN_CODE ?? "").trim();
  if (!email || code.length < MIN_ADMIN_CODE_LENGTH) return null;
  return { email, code };
}

/* ---------------------------------------------------------------- sessions */

const tokenHash = (token: string) => createHash("sha256").update(token).digest("base64url");

export interface Session {
  id: string;
  role: "student" | "admin";
  userId: string | null;
  email: string;
}

async function createSession(args: {
  role: Session["role"];
  userId: string | null;
  ms: number;
  ip: string;
  userAgent: string;
}): Promise<{ token: string; expires: Date }> {
  const token = randomBytes(32).toString("base64url");
  const expires = new Date(Date.now() + args.ms);
  await db()`
    INSERT INTO sessions (id, user_id, role, expires_at, ip, user_agent)
    VALUES (${tokenHash(token)}, ${args.userId}, ${args.role}, ${expires}, ${args.ip}, ${args.userAgent.slice(0, 300)})`;
  return { token, expires };
}

/** Resolves a cookie token to a live session, or null. Disabled students are out. */
export async function sessionFromToken(token: string | undefined, role: Session["role"]): Promise<Session | null> {
  if (!token || token.length > 100) return null;
  const rows = await db()<{ id: string; user_id: string | null; email: string | null; status: string | null }[]>`
    SELECT s.id, s.user_id, u.email, u.status
    FROM sessions s LEFT JOIN users u ON u.id = s.user_id
    WHERE s.id = ${tokenHash(token)} AND s.role = ${role} AND s.expires_at > now()`;
  const r = rows[0];
  if (!r) return null;
  if (role === "student") {
    if (!r.user_id || r.status !== "active") return null;
    return { id: r.id, role, userId: r.user_id, email: r.email ?? "" };
  }
  const admin = adminCredentials();
  if (!admin) return null;
  return { id: r.id, role, userId: null, email: admin.email };
}

export async function endSession(token: string | undefined) {
  if (!token) return;
  await db()`DELETE FROM sessions WHERE id = ${tokenHash(token)}`;
}

export async function revokeUserSessions(userId: string) {
  await db()`DELETE FROM sessions WHERE user_id = ${userId}`;
}

/* ---------------------------------------------------------------- login */

export type LoginResult =
  | { ok: true; token: string; expires: Date; userId: string | null }
  | { ok: false; error: string; status: number };

async function ipBlocked(ip: string): Promise<boolean> {
  const since = new Date(Date.now() - LOCK_MS);
  const [{ n }] = await db()<{ n: number }[]>`
    SELECT count(*)::int AS n FROM login_failures WHERE ip = ${ip} AND at > ${since}`;
  return n >= MAX_FAILS_PER_IP;
}

async function noteIpFailure(ip: string, email: string) {
  const sql = db();
  await sql`INSERT INTO login_failures (ip, email) VALUES (${ip}, ${email.slice(0, 200)})`;
  // Opportunistic pruning keeps the table at roughly one window of rows.
  if (Math.random() < 0.05) await sql`DELETE FROM login_failures WHERE at < ${new Date(Date.now() - LOCK_MS)}`;
}

const tooMany = (): LoginResult => ({
  ok: false,
  error: "Too many tries. Wait 15 minutes, or ask your admin to reset your code.",
  status: 429,
});

export async function loginStudent(args: { email: string; code: string; ip: string; userAgent: string }): Promise<LoginResult> {
  const email = normalizeEmail(args.email);
  if (await ipBlocked(args.ip)) return tooMany();

  const sql = db();
  const [user] = await sql<{ id: string; code_hash: string; status: string; locked_until: Date | null }[]>`
    SELECT id, code_hash, status, locked_until FROM users WHERE email = ${email}`;

  if (user?.locked_until && user.locked_until.getTime() > Date.now()) return tooMany();

  const good = user && isStudentCode(args.code) ? await verifyCode(args.code, user.code_hash) : false;
  if (!user || !good) {
    await noteIpFailure(args.ip, email);
    if (user) {
      await sql`
        UPDATE users SET
          failed_logins = failed_logins + 1,
          locked_until = CASE WHEN failed_logins + 1 >= ${MAX_FAILS_PER_ACCOUNT} THEN ${new Date(Date.now() + LOCK_MS)}::timestamptz ELSE locked_until END
        WHERE id = ${user.id}`;
    }
    return { ok: false, error: GENERIC_LOGIN_ERROR, status: 401 };
  }
  if (user.status !== "active") {
    return { ok: false, error: "This account is paused. Ask your admin.", status: 403 };
  }

  await sql`UPDATE users SET failed_logins = 0, locked_until = NULL, last_login_at = now() WHERE id = ${user.id}`;
  const s = await createSession({ role: "student", userId: user.id, ms: STUDENT_SESSION_MS, ip: args.ip, userAgent: args.userAgent });
  return { ok: true, ...s, userId: user.id };
}

/*
 * The admin's lockout counter lives in login_failures under a fixed email
 * key, so it survives restarts like the student one.
 */
export async function loginAdmin(args: { email: string; code: string; ip: string; userAgent: string }): Promise<LoginResult> {
  const admin = adminCredentials();
  if (!admin) {
    return {
      ok: false,
      error: `Admin sign-in is off. Set DSOLVE_ADMIN_EMAIL and a DSOLVE_ADMIN_CODE of at least ${MIN_ADMIN_CODE_LENGTH} characters.`,
      status: 503,
    };
  }
  if (await ipBlocked(args.ip)) return tooMany();

  const since = new Date(Date.now() - LOCK_MS);
  const [{ n }] = await db()<{ n: number }[]>`
    SELECT count(*)::int AS n FROM login_failures WHERE email = '__admin__' AND at > ${since}`;
  if (n >= MAX_FAILS_PER_ACCOUNT) return tooMany();

  const good = safeEqual(normalizeEmail(args.email), admin.email) && safeEqual(args.code.trim(), admin.code);
  if (!good) {
    await noteIpFailure(args.ip, "__admin__");
    return { ok: false, error: GENERIC_LOGIN_ERROR, status: 401 };
  }
  const s = await createSession({ role: "admin", userId: null, ms: ADMIN_SESSION_MS, ip: args.ip, userAgent: args.userAgent });
  return { ok: true, ...s, userId: null };
}

/* ---------------------------------------------------------------- request guards */

export class AuthError extends Error {
  constructor(
    readonly status: 401 | 403,
    message: string,
  ) {
    super(message);
    this.name = "AuthError";
  }
}

function readCookie(req: Request, name: string): string | undefined {
  const header = req.headers.get("cookie");
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const i = part.indexOf("=");
    if (i > 0 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return undefined;
}

export interface StudentSession extends Session {
  role: "student";
  userId: string;
}

export async function requireUser(req: Request): Promise<StudentSession> {
  const s = await sessionFromToken(readCookie(req, STUDENT_COOKIE), "student");
  if (!s) throw new AuthError(401, "Please sign in again.");
  return s as StudentSession;
}

export async function requireAdmin(req: Request): Promise<Session> {
  const s = await sessionFromToken(readCookie(req, ADMIN_COOKIE), "admin");
  if (!s) throw new AuthError(401, "Admin sign-in required.");
  return s;
}

export const tokenFrom = readCookie;

export function sessionCookie(name: string, token: string, expires: Date): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${name}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Expires=${expires.toUTCString()}${secure}`;
}

export function clearCookie(name: string): string {
  return `${name}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0`;
}

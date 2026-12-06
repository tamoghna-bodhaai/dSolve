import { generateCode, hashCode, isEmail, normalizeEmail, revokeUserSessions } from "./auth";
import { adjust } from "./credits";
import { db } from "./db";
import { HttpError } from "./http";

/**
 * Everything the admin panel reads and changes. Each mutation writes an audit
 * row; reads are plain aggregate SQL over `usage_events`, `solves` and
 * `users` — enough for one server's worth of students without a warehouse.
 */

export async function audit(actor: string, action: string, target = "", detail: Record<string, unknown> = {}, ip = "") {
  try {
    await db()`INSERT INTO audit_log (actor, action, target, detail, ip) VALUES (${actor}, ${action}, ${target}, ${db().json(detail as never)}, ${ip})`;
  } catch (err) {
    console.error("[audit] failed", err);
  }
}

/* ---------------------------------------------------------------- students */

export interface StudentRow {
  id: string;
  email: string;
  credits: number;
  status: "active" | "disabled";
  note: string;
  created_at: Date;
  last_login_at: Date | null;
  locked_until: Date | null;
  /** Computed in SQL so the UI never compares against its own clock. */
  is_locked: boolean;
  solves: number;
  spent_usd: number;
  last_active: Date | null;
}

export async function listStudents(q = ""): Promise<StudentRow[]> {
  const like = `%${q.trim().toLowerCase()}%`;
  return db()<StudentRow[]>`
    SELECT u.id, u.email, u.credits, u.status, u.note, u.created_at, u.last_login_at, u.locked_until,
           COALESCE(u.locked_until > now(), false) AS is_locked,
           COALESCE(x.solves, 0)::int AS solves, COALESCE(x.spent, 0)::float8 AS spent_usd, x.last_active
    FROM users u
    LEFT JOIN (
      SELECT user_id, count(*) FILTER (WHERE kind = 'solve') AS solves, sum(cost_usd) AS spent, max(created_at) AS last_active
      FROM usage_events GROUP BY user_id
    ) x ON x.user_id = u.id
    WHERE ${q.trim() === ""} OR u.email LIKE ${like} OR lower(u.note) LIKE ${like}
    ORDER BY u.created_at DESC
    LIMIT 500`;
}

export async function createStudent(args: { email: string; credits: number; note: string }, actor: string, ip: string) {
  const email = normalizeEmail(args.email);
  if (!isEmail(email)) throw new HttpError(400, "That isn't a valid email address.");
  const credits = Math.max(0, Math.min(100_000, Math.floor(args.credits)));
  const code = generateCode();
  const sql = db();
  const [exists] = await sql`SELECT 1 FROM users WHERE email = ${email}`;
  if (exists) throw new HttpError(409, "A student with that email already exists.");
  const [u] = await sql<{ id: string }[]>`
    INSERT INTO users (email, code_hash, credits, note) VALUES (${email}, ${await hashCode(code)}, 0, ${args.note.slice(0, 200)})
    RETURNING id`;
  if (credits > 0) await adjust(u.id, credits, "grant:initial", "", actor);
  await audit(actor, "student.create", email, { credits }, ip);
  return { id: u.id, email, code };
}

export async function resetCode(id: string, actor: string, ip: string) {
  const code = generateCode();
  const [u] = await db()<{ email: string }[]>`
    UPDATE users SET code_hash = ${await hashCode(code)}, failed_logins = 0, locked_until = NULL
    WHERE id = ${id} RETURNING email`;
  if (!u) throw new HttpError(404, "No such student.");
  await revokeUserSessions(id);
  await audit(actor, "student.reset-code", u.email, {}, ip);
  return { email: u.email, code };
}

export async function updateStudent(
  id: string,
  change: { status?: "active" | "disabled"; note?: string; creditDelta?: number; reason?: string; revokeSessions?: boolean },
  actor: string,
  ip: string,
) {
  const sql = db();
  const [u] = await sql<{ email: string }[]>`SELECT email FROM users WHERE id = ${id}`;
  if (!u) throw new HttpError(404, "No such student.");
  if (change.status) {
    await sql`UPDATE users SET status = ${change.status} WHERE id = ${id}`;
    if (change.status === "disabled") await revokeUserSessions(id);
    await audit(actor, `student.${change.status === "disabled" ? "disable" : "enable"}`, u.email, {}, ip);
  }
  if (typeof change.note === "string") {
    await sql`UPDATE users SET note = ${change.note.slice(0, 200)} WHERE id = ${id}`;
  }
  if (change.creditDelta && Number.isInteger(change.creditDelta)) {
    const reason = (change.reason ?? "").trim().slice(0, 120) || "manual";
    const balance = await adjust(id, change.creditDelta, change.creditDelta > 0 ? "grant" : "deduct", reason, actor);
    await audit(actor, "student.credits", u.email, { delta: change.creditDelta, reason, balance }, ip);
  }
  if (change.revokeSessions) {
    await revokeUserSessions(id);
    await audit(actor, "student.revoke-sessions", u.email, {}, ip);
  }
}

export async function deleteStudent(id: string, actor: string, ip: string) {
  const [u] = await db()<{ email: string }[]>`DELETE FROM users WHERE id = ${id} RETURNING email`;
  if (!u) throw new HttpError(404, "No such student.");
  await audit(actor, "student.delete", u.email, {}, ip);
}

export async function studentDetail(id: string) {
  const sql = db();
  const [student] = await listStudentsById(id);
  if (!student) return null;
  const [ledger, usage, sessions] = await Promise.all([
    sql`SELECT delta, balance_after, reason, ref, actor, created_at FROM credit_ledger WHERE user_id = ${id} ORDER BY created_at DESC LIMIT 100`,
    sql`SELECT id, kind, solve_id, credits, cost_usd, ms, status, error, created_at FROM usage_events WHERE user_id = ${id} ORDER BY created_at DESC LIMIT 100`,
    sql`SELECT count(*)::int AS n, max(created_at) AS latest FROM sessions WHERE user_id = ${id} AND expires_at > now()`,
  ]);
  return { student, ledger, usage, sessions: sessions[0] };
}

async function listStudentsById(id: string) {
  return db()<StudentRow[]>`
    SELECT u.id, u.email, u.credits, u.status, u.note, u.created_at, u.last_login_at, u.locked_until,
           COALESCE(u.locked_until > now(), false) AS is_locked,
           (SELECT count(*)::int FROM usage_events WHERE user_id = u.id AND kind = 'solve') AS solves,
           (SELECT COALESCE(sum(cost_usd), 0)::float8 FROM usage_events WHERE user_id = u.id) AS spent_usd,
           (SELECT max(created_at) FROM usage_events WHERE user_id = u.id) AS last_active
    FROM users u WHERE u.id = ${id}`;
}

/* ---------------------------------------------------------------- monitoring */

export async function overview() {
  const sql = db();
  const day = new Date(Date.now() - 24 * 3600_000);
  const week = new Date(Date.now() - 7 * 24 * 3600_000);

  const [totals, byKind, byModel, latency, errors, students, daily, tryFirst] = await Promise.all([
    sql`
      SELECT
        count(*) FILTER (WHERE created_at > ${day})::int AS requests_24h,
        count(*) FILTER (WHERE created_at > ${day} AND status = 'failed')::int AS failed_24h,
        count(DISTINCT user_id) FILTER (WHERE created_at > ${day})::int AS active_24h,
        COALESCE(sum(cost_usd) FILTER (WHERE created_at > ${day}), 0)::float8 AS spend_24h,
        COALESCE(sum(credits) FILTER (WHERE created_at > ${day}), 0)::int AS credits_24h,
        count(*)::int AS requests_7d,
        count(*) FILTER (WHERE status = 'failed')::int AS failed_7d,
        count(DISTINCT user_id)::int AS active_7d,
        COALESCE(sum(cost_usd), 0)::float8 AS spend_7d,
        COALESCE(sum(credits), 0)::int AS credits_7d
      FROM usage_events WHERE created_at > ${week}`,
    sql`
      SELECT kind, count(*)::int AS n, COALESCE(sum(cost_usd), 0)::float8 AS cost,
             count(*) FILTER (WHERE status = 'failed')::int AS failed
      FROM usage_events WHERE created_at > ${week} GROUP BY kind ORDER BY n DESC`,
    sql`
      SELECT c->>'model' AS model, c->>'role' AS role, count(*)::int AS calls,
             COALESCE(sum((c->>'cost')::float8), 0)::float8 AS cost,
             COALESCE(avg((c->>'ms')::float8), 0)::float8 AS avg_ms
      FROM usage_events, jsonb_array_elements(calls) c
      WHERE created_at > ${week}
      GROUP BY 1, 2 ORDER BY cost DESC LIMIT 30`,
    sql`
      SELECT kind,
             COALESCE(percentile_cont(0.5) WITHIN GROUP (ORDER BY ms), 0)::float8 AS p50,
             COALESCE(percentile_cont(0.95) WITHIN GROUP (ORDER BY ms), 0)::float8 AS p95
      FROM usage_events WHERE created_at > ${week} AND status = 'ok' GROUP BY kind`,
    sql`
      SELECT e.id, e.kind, e.error, e.created_at, e.solve_id, u.email
      FROM usage_events e LEFT JOIN users u ON u.id = e.user_id
      WHERE e.status = 'failed' ORDER BY e.created_at DESC LIMIT 15`,
    sql`SELECT count(*)::int AS total, count(*) FILTER (WHERE status = 'active')::int AS active,
               COALESCE(sum(credits), 0)::int AS credits_outstanding FROM users`,
    sql`
      SELECT to_char(date_trunc('day', created_at), 'YYYY-MM-DD') AS day,
             count(*)::int AS requests, COALESCE(sum(cost_usd), 0)::float8 AS cost
      FROM usage_events WHERE created_at > ${new Date(Date.now() - 14 * 24 * 3600_000)}
      GROUP BY 1 ORDER BY 1`,
    sql`
      SELECT count(*) FILTER (WHERE try_first)::int AS try_first,
             count(*) FILTER (WHERE try_first AND gave_up)::int AS gave_up,
             count(*) FILTER (WHERE try_first AND hint_used)::int AS hint_used,
             (SELECT count(DISTINCT solve_id)::int FROM attempts WHERE created_at > ${week}) AS attempted,
             (SELECT count(*)::int FROM attempts a WHERE created_at > ${week} AND verdict = 'correct'
                AND NOT EXISTS (SELECT 1 FROM attempts b WHERE b.solve_id = a.solve_id AND b.created_at < a.created_at)
                AND NOT EXISTS (SELECT 1 FROM live_sessions l WHERE l.solve_id = a.solve_id)) AS first_try_correct
      FROM solves WHERE created_at > ${week}`,
  ]);
  return { totals: totals[0], byKind, byModel, latency, errors, students: students[0], daily, tryFirst: tryFirst[0] };
}

export async function listUsage(f: { kind?: string; status?: string; email?: string; limit?: number; before?: number }) {
  const sql = db();
  const limit = Math.min(Math.max(f.limit ?? 100, 1), 1000);
  return sql`
    SELECT e.id, e.kind, e.solve_id, e.credits, e.cost_usd, e.ms, e.status, e.error, e.ip, e.created_at, e.calls, u.email
    FROM usage_events e LEFT JOIN users u ON u.id = e.user_id
    WHERE (${f.kind ?? ""} = '' OR e.kind = ${f.kind ?? ""})
      AND (${f.status ?? ""} = '' OR e.status = ${f.status ?? ""})
      AND (${f.email ?? ""} = '' OR u.email LIKE ${`%${(f.email ?? "").toLowerCase()}%`})
      AND (${f.before ?? 0}::bigint = 0 OR e.id < ${f.before ?? 0})
    ORDER BY e.id DESC LIMIT ${limit}`;
}

export async function listAllSolves(f: { email?: string; subject?: string; status?: string; userId?: string; limit?: number; before?: string }) {
  const sql = db();
  const limit = Math.min(Math.max(f.limit ?? 100, 1), 500);
  return sql`
    SELECT s.id, s.created_at, s.source, s.instruction, s.try_first, s.locked, s.status, s.tier, s.cost_usd, s.credits,
           s.classification->>'subject' AS subject, s.classification->>'topic' AS topic,
           s.classification->>'questionType' AS question_type, s.solution->>'finalAnswer' AS final_answer,
           s.meta->'check'->>'status' AS check_status, s.thumb, s.gave_up, s.hint_used, u.email,
           (SELECT count(*)::int FROM attempts a WHERE a.solve_id = s.id) AS attempts
    FROM solves s JOIN users u ON u.id = s.user_id
    WHERE (${f.email ?? ""} = '' OR u.email LIKE ${`%${(f.email ?? "").toLowerCase()}%`})
      AND (${f.userId ?? ""} = '' OR s.user_id::text = ${f.userId ?? ""})
      AND (${f.subject ?? ""} = '' OR s.classification->>'subject' = ${f.subject ?? ""})
      AND (${f.status ?? ""} = '' OR s.status = ${f.status ?? ""})
      AND (${f.before ?? ""} = '' OR s.created_at < ${f.before ? new Date(f.before) : new Date()})
    ORDER BY s.created_at DESC LIMIT ${limit}`;
}

export async function solveDetail(id: string) {
  const sql = db();
  const [solve] = await sql`
    SELECT s.*, u.email FROM solves s JOIN users u ON u.id = s.user_id WHERE s.id = ${id}`;
  if (!solve) return null;
  const attempts = await sql`
    SELECT id, photo, review, verdict, credits, cost_usd, created_at FROM attempts WHERE solve_id = ${id} ORDER BY created_at`;
  const usage = await sql`
    SELECT id, kind, credits, cost_usd, ms, status, error, calls, created_at FROM usage_events WHERE solve_id = ${id} ORDER BY created_at`;
  return { solve, attempts, usage };
}

export async function listAudit(limit = 200) {
  return db()`SELECT id, actor, action, target, detail, ip, created_at FROM audit_log ORDER BY id DESC LIMIT ${Math.min(limit, 1000)}`;
}

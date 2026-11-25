import { requireUser } from "@/lib/auth";
import { balanceOf, prices } from "@/lib/credits";
import { cfgInt } from "@/lib/config";
import { db } from "@/lib/db";
import { handle, json } from "@/lib/http";

/** Who is signed in, their balance, and what things cost — for the header and the capture screen. */
export const GET = handle(async (req) => {
  const s = await requireUser(req);
  const [u] = await db()<{ try_first: boolean }[]>`SELECT try_first FROM users WHERE id = ${s.userId}`;
  return json({
    id: s.userId,
    email: s.email,
    credits: await balanceOf(s.userId),
    prices: prices(),
    maxQuestions: cfgInt("DSOLVE_MAX_QUESTIONS"),
    tryFirst: u?.try_first ?? false,
  });
});

/** Remembers the student's try-first preference. */
export const PATCH = handle(async (req) => {
  const s = await requireUser(req);
  const body = (await req.json().catch(() => ({}))) as { tryFirst?: unknown };
  if (typeof body.tryFirst === "boolean") {
    await db()`UPDATE users SET try_first = ${body.tryFirst} WHERE id = ${s.userId}`;
  }
  return json({ ok: true });
});

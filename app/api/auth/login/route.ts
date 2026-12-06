import { STUDENT_COOKIE, loginStudent, sessionCookie } from "@/lib/auth";
import { handle, ipOf, json, readJson, userAgentOf } from "@/lib/http";

export const POST = handle(async (req) => {
  const body = await readJson<{ email?: unknown; code?: unknown }>(req, 4096);
  const email = typeof body.email === "string" ? body.email : "";
  const code = typeof body.code === "string" ? body.code.trim() : "";
  const r = await loginStudent({ email, code, ip: ipOf(req), userAgent: userAgentOf(req) });
  if (!r.ok) return json({ error: r.error }, r.status);
  return json({ ok: true }, 200, { "set-cookie": sessionCookie(STUDENT_COOKIE, r.token, r.expires) });
});

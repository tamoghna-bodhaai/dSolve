import { ADMIN_COOKIE, loginAdmin, sessionCookie } from "@/lib/auth";
import { audit } from "@/lib/admin";
import { handle, ipOf, json, readJson, userAgentOf } from "@/lib/http";

export const POST = handle(async (req) => {
  const body = await readJson<{ email?: unknown; code?: unknown }>(req, 4096);
  const email = typeof body.email === "string" ? body.email : "";
  const code = typeof body.code === "string" ? body.code : "";
  const r = await loginAdmin({ email, code, ip: ipOf(req), userAgent: userAgentOf(req) });
  if (!r.ok) return json({ error: r.error }, r.status);
  await audit("admin", "admin.login", "", {}, ipOf(req));
  return json({ ok: true }, 200, { "set-cookie": sessionCookie(ADMIN_COOKIE, r.token, r.expires) });
});

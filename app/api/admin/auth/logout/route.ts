import { ADMIN_COOKIE, clearCookie, endSession, tokenFrom } from "@/lib/auth";
import { handle, json } from "@/lib/http";

export const POST = handle(async (req) => {
  await endSession(tokenFrom(req, ADMIN_COOKIE));
  return json({ ok: true }, 200, { "set-cookie": clearCookie(ADMIN_COOKIE) });
});

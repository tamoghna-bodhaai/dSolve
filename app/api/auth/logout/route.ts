import { STUDENT_COOKIE, clearCookie, endSession, tokenFrom } from "@/lib/auth";
import { handle, json } from "@/lib/http";

export const POST = handle(async (req) => {
  await endSession(tokenFrom(req, STUDENT_COOKIE));
  return json({ ok: true }, 200, { "set-cookie": clearCookie(STUDENT_COOKIE) });
});

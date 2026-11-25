import { db } from "@/lib/db";

/**
 * Liveness + database reachability, for Railway's deploy healthcheck and
 * uptime monitors. A new release only receives traffic once this answers 200,
 * so it checks the one dependency every request needs. Deliberately not
 * wrapped in `handle()`: no settings load, no auth, nothing that can fail for
 * reasons other than "this instance cannot serve".
 */
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    await db()`SELECT 1`;
    return Response.json({ ok: true }, { headers: { "cache-control": "no-store" } });
  } catch {
    return Response.json({ ok: false, error: "database unreachable" }, { status: 503, headers: { "cache-control": "no-store" } });
  }
}

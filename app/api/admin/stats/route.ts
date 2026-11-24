import { overview } from "@/lib/admin";
import { requireAdmin } from "@/lib/auth";
import { handle, json } from "@/lib/http";
import { snapshot } from "@/lib/inflight";

export const GET = handle(async (req) => {
  await requireAdmin(req);
  const now = Date.now();
  return json({
    ...(await overview()),
    live: snapshot().map((r) => ({ ...r, elapsedMs: now - r.startedAt })),
  });
});

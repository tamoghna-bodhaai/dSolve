import { resetCode } from "@/lib/admin";
import { requireAdmin } from "@/lib/auth";
import { handle, ipOf, json } from "@/lib/http";

type Ctx = { params: Promise<{ id: string }> };

/** Issues a new code (shown once), clears any lockout and signs the student out everywhere. */
export const POST = handle(async (req, { params }: Ctx) => {
  const admin = await requireAdmin(req);
  return json(await resetCode((await params).id, admin.email, ipOf(req)));
});

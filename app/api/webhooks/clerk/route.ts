import { verifyWebhook } from "@clerk/nextjs/webhooks";
import type { NextRequest } from "next/server";
import { audit } from "@/lib/admin";
import { linkOrCreate } from "@/lib/auth";
import { db } from "@/lib/db";
import { HttpError, handle, json } from "@/lib/http";

/**
 * Clerk → dSolve user sync. Signed with CLERK_WEBHOOK_SIGNING_SECRET (Svix).
 *
 * The lazy path in `ensureUser` already creates rows on first request, so this
 * is the safety net and the only way to hear about changes made outside the
 * app: an email changed in the account screen, a user deleted from the Clerk
 * dashboard. Every handler is idempotent because Svix retries.
 */

interface ClerkUserPayload {
  id: string;
  primary_email_address_id: string | null;
  email_addresses: { id: string; email_address: string; verification: { status: string } | null }[];
}

function verifiedPrimaryEmail(u: ClerkUserPayload): string | null {
  const e = u.email_addresses.find((x) => x.id === u.primary_email_address_id);
  return e && e.verification?.status === "verified" ? e.email_address.trim().toLowerCase() : null;
}

const isUniqueViolation = (err: unknown) => (err as { code?: string } | null)?.code === "23505";

export const POST = handle(async (req) => {
  let evt;
  try {
    evt = await verifyWebhook(req as NextRequest);
  } catch {
    throw new HttpError(400, "Invalid webhook signature.");
  }

  switch (evt.type) {
    case "user.created":
    case "user.updated": {
      const u = evt.data as unknown as ClerkUserPayload;
      const email = verifiedPrimaryEmail(u);
      if (!email) break; // unverified: wait for the update that verifies it
      try {
        const [existing] = await db()<{ email: string }[]>`SELECT email FROM users WHERE clerk_id = ${u.id}`;
        if (!existing) {
          await linkOrCreate(u.id, email);
          await audit("clerk", "student.signup", email, { clerkId: u.id });
        } else if (existing.email !== email) {
          await db()`UPDATE users SET email = ${email} WHERE clerk_id = ${u.id}`;
          await audit("clerk", "student.email-change", email, { from: existing.email, clerkId: u.id });
        }
      } catch (err) {
        // Another row already holds this email. Don't make Svix retry forever.
        if (!isUniqueViolation(err)) throw err;
        console.error("[clerk webhook] email already belongs to another student", u.id);
        await audit("clerk", "student.email-conflict", email, { clerkId: u.id });
      }
      break;
    }
    case "user.deleted": {
      const id = evt.data.id;
      if (!id) break;
      const [gone] = await db()<{ email: string }[]>`DELETE FROM users WHERE clerk_id = ${id} RETURNING email`;
      if (gone) await audit("clerk", "student.delete", gone.email, { clerkId: id });
      break;
    }
    default:
      break; // subscribed to more than we need: acknowledge and ignore
  }
  return json({ ok: true });
});

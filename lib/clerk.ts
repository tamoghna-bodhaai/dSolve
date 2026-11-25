import { clerkClient } from "@clerk/nextjs/server";

/**
 * Every call dSolve makes to Clerk's backend API, in one place. Kept thin and
 * separate from lib/auth.ts so tests mock this module instead of the network,
 * and so the rest of the app never imports Clerk's server SDK directly.
 */

export interface ClerkIdentity {
  /** Lower-cased primary email, only if Clerk has verified it; else null. */
  email: string | null;
  role: string | null;
}

export async function clerkIdentity(clerkId: string): Promise<ClerkIdentity> {
  const user = await (await clerkClient()).users.getUser(clerkId);
  const primary = user.emailAddresses.find((e) => e.id === user.primaryEmailAddressId);
  const verified = primary?.verification?.status === "verified";
  const role = (user.publicMetadata as { role?: unknown } | null)?.role;
  return {
    email: verified && primary ? primary.emailAddress.trim().toLowerCase() : null,
    role: typeof role === "string" ? role : null,
  };
}

/** Pausing a student also bans them in Clerk, so they cannot start new sessions. */
export async function setClerkBanned(clerkId: string, banned: boolean): Promise<void> {
  const users = (await clerkClient()).users;
  await (banned ? users.banUser(clerkId) : users.unbanUser(clerkId));
}

export async function activeClerkSessions(clerkId: string): Promise<number> {
  const { data } = await (await clerkClient()).sessions.getSessionList({ userId: clerkId, status: "active", limit: 100 });
  return data.length;
}

/** Signs the user out of every device. */
export async function revokeClerkSessions(clerkId: string): Promise<void> {
  const client = await clerkClient();
  const { data } = await client.sessions.getSessionList({ userId: clerkId, status: "active", limit: 100 });
  await Promise.all(data.map((s) => client.sessions.revokeSession(s.id)));
}

export async function deleteClerkUser(clerkId: string): Promise<void> {
  await (await clerkClient()).users.deleteUser(clerkId);
}

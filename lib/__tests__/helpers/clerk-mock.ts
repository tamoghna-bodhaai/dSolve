import { vi } from "vitest";

/**
 * Clerk, faked for every test file (registered in vitest.config.mts).
 *
 * `clerkMock.userId` / `.claims` are what `auth()` returns; identities stand
 * in for Clerk's user records; the backend calls dSolve makes are recorded.
 * No test touches the network.
 */
export interface ClerkMockState {
  userId: string | null;
  claims: Record<string, unknown> | undefined;
  identities: Map<string, { email: string | null; role: string | null }>;
  identityLookups: number;
  banned: Set<string>;
  revoked: string[];
  deleted: string[];
  deleteFails: boolean;
}

const g = globalThis as unknown as { __clerkMock?: ClerkMockState };
export const clerkMock: ClerkMockState = (g.__clerkMock ??= {
  userId: null,
  claims: undefined,
  identities: new Map(),
  identityLookups: 0,
  banned: new Set(),
  revoked: [],
  deleted: [],
  deleteFails: false,
});

vi.mock("@clerk/nextjs/server", () => ({
  auth: async () => ({ userId: clerkMock.userId, sessionClaims: clerkMock.claims }),
  clerkClient: async () => {
    throw new Error("Tests must not call Clerk's API; mock lib/clerk.ts instead.");
  },
}));

vi.mock("../../clerk", () => ({
  clerkIdentity: async (id: string) => {
    clerkMock.identityLookups++;
    return clerkMock.identities.get(id) ?? { email: null, role: null };
  },
  setClerkBanned: async (id: string, banned: boolean) => {
    if (banned) clerkMock.banned.add(id);
    else clerkMock.banned.delete(id);
  },
  revokeClerkSessions: async (id: string) => {
    clerkMock.revoked.push(id);
  },
  activeClerkSessions: async () => 2,
  deleteClerkUser: async (id: string) => {
    if (clerkMock.deleteFails) throw new Error("clerk down");
    clerkMock.deleted.push(id);
  },
}));

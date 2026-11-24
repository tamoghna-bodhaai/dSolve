import postgres from "postgres";

/**
 * The one Postgres client.
 *
 * Kept on `globalThis` so `next dev` hot reloads reuse the pool instead of
 * opening a new one per edit. Plain SQL through the `postgres` tagged
 * template: every interpolation is a bound parameter, never string-spliced.
 */

export class MissingDatabaseError extends Error {
  constructor() {
    super("DATABASE_URL is not set. See .env.local.example.");
    this.name = "MissingDatabaseError";
  }
}

export type Sql = postgres.Sql;

const g = globalThis as unknown as { __dsolveSql?: Sql };

export function db(): Sql {
  if (g.__dsolveSql) return g.__dsolveSql;
  const url = process.env.DATABASE_URL?.trim();
  if (!url) throw new MissingDatabaseError();
  g.__dsolveSql = postgres(url, {
    max: Number(process.env.DATABASE_POOL_MAX ?? 10),
    idle_timeout: 30,
    // Timestamps come back as Date; bigint ids as numbers (they stay far below 2^53).
    types: {
      int8: { to: 20, from: [20], serialize: (x: number) => String(x), parse: (x: string) => Number(x) },
    },
    transform: { undefined: null },
    onnotice: () => {},
  });
  return g.__dsolveSql;
}

/** Test seam: point the app at a specific client (pglite in tests). */
export function setDb(sql: Sql | undefined) {
  g.__dsolveSql = sql;
}

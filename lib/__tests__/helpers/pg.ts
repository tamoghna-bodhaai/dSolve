import { PGlite } from "@electric-sql/pglite";
import { PGLiteSocketServer } from "@electric-sql/pglite-socket";
import postgres from "postgres";
import { migrate } from "../../../scripts/migrate";
import { setDb, type Sql } from "../../db";

/**
 * A real Postgres (PGlite, in-process WASM) behind a real wire-protocol
 * socket, so the app's own `postgres` client and SQL run unchanged. No Docker.
 */
export async function startTestDb(): Promise<{ sql: Sql; stop: () => Promise<void> }> {
  const pg = await PGlite.create();
  const port = 30000 + Math.floor(Math.random() * 20000);
  const server = new PGLiteSocketServer({ db: pg, port, host: "127.0.0.1", maxConnections: 10 });
  await server.start();
  const sql = postgres(`postgres://postgres@127.0.0.1:${port}/postgres`, {
    // One connection: PGlite serves every socket from a single backend, so
    // statements from parallel connections overwrite each other. Concurrent
    // calls still queue through this pool, which exercises the same SQL —
    // true parallel isolation is Postgres's row locking, not ours to test.
    max: 1,
    onnotice: () => {},
    transform: { undefined: null },
    types: {
      int8: { to: 20, from: [20], serialize: (x: number) => String(x), parse: (x: string) => Number(x) },
    },
  });
  await migrate(sql, undefined, () => {});
  setDb(sql);
  return {
    sql,
    stop: async () => {
      setDb(undefined);
      await sql.end({ timeout: 1 });
      await server.stop();
      await pg.close();
    },
  };
}

import { cfgInt } from "./config";
import { db } from "./db";

/**
 * Credits: a balance on the user row plus an append-only ledger.
 *
 * A charge is one conditional UPDATE, so two requests racing for the last
 * credit cannot both win — no Redis lock, no read-then-write. The ledger row
 * is written in the same transaction, so the balance and its history never
 * disagree.
 */

export type Priced = "solve" | "attempt" | "practice" | "tutor" | "live";

const PRICE_KEY: Record<Priced, string> = {
  solve: "DSOLVE_PRICE_SOLVE",
  attempt: "DSOLVE_PRICE_ATTEMPT",
  practice: "DSOLVE_PRICE_PRACTICE",
  tutor: "DSOLVE_PRICE_TUTOR",
  live: "DSOLVE_PRICE_LIVE",
};

/** Current price of one unit of `kind`, from admin settings / env / default. */
export const priceOf = (kind: Priced) => cfgInt(PRICE_KEY[kind]);

export interface Prices {
  solve: number;
  attempt: number;
  practice: number;
  tutor: number;
  live: number;
}

export const prices = (): Prices => ({
  solve: priceOf("solve"),
  attempt: priceOf("attempt"),
  practice: priceOf("practice"),
  tutor: priceOf("tutor"),
  live: priceOf("live"),
});

export class InsufficientCreditsError extends Error {
  constructor(
    readonly needed: number,
    readonly balance: number,
  ) {
    super(
      balance === 0
        ? "You're out of credits. Ask your admin for more."
        : `This needs ${needed} credit${needed === 1 ? "" : "s"} and you have ${balance}. Ask your admin for more.`,
    );
    this.name = "InsufficientCreditsError";
  }
}

export async function balanceOf(userId: string): Promise<number> {
  const [r] = await db()<{ credits: number }[]>`SELECT credits FROM users WHERE id = ${userId}`;
  return r?.credits ?? 0;
}

/**
 * Takes `amount` credits, or throws `InsufficientCreditsError` and takes
 * nothing. A zero amount is a no-op that still reports the balance.
 */
export async function charge(userId: string, amount: number, reason: string, ref = ""): Promise<number> {
  if (amount <= 0) return balanceOf(userId);
  return db().begin(async (tx) => {
    const rows = await tx<{ credits: number }[]>`
      UPDATE users SET credits = credits - ${amount}
      WHERE id = ${userId} AND credits >= ${amount}
      RETURNING credits`;
    if (!rows[0]) {
      const [r] = await tx<{ credits: number }[]>`SELECT credits FROM users WHERE id = ${userId}`;
      throw new InsufficientCreditsError(amount, r?.credits ?? 0);
    }
    await tx`
      INSERT INTO credit_ledger (user_id, delta, balance_after, reason, ref)
      VALUES (${userId}, ${-amount}, ${rows[0].credits}, ${`charge:${reason}`}, ${ref})`;
    return rows[0].credits;
  });
}

/** Gives credits back (failed work) or grants them (admin). Negative deducts, floored at 0. */
export async function adjust(userId: string, delta: number, reason: string, ref = "", actor = "system"): Promise<number> {
  if (delta === 0) return balanceOf(userId);
  return db().begin(async (tx) => {
    const [cur] = await tx<{ credits: number }[]>`SELECT credits FROM users WHERE id = ${userId} FOR UPDATE`;
    if (!cur) throw new Error("No such user.");
    const [r] = await tx<{ credits: number }[]>`
      UPDATE users SET credits = GREATEST(0, credits + ${delta}) WHERE id = ${userId} RETURNING credits`;
    await tx`
      INSERT INTO credit_ledger (user_id, delta, balance_after, reason, ref, actor)
      VALUES (${userId}, ${r.credits - cur.credits}, ${r.credits}, ${reason}, ${ref}, ${actor})`;
    return r.credits;
  });
}

export const refund = (userId: string, amount: number, reason: string, ref = "") =>
  amount > 0 ? adjust(userId, amount, `refund:${reason}`, ref) : balanceOf(userId);

import { beforeEach, describe, expect, it } from "vitest";
import { __reset, clientKey, take } from "../ratelimit";

describe("rate limiting", () => {
  beforeEach(() => __reset());

  it("allows a burst, then refuses", () => {
    const key = "1.2.3.4";
    const allowed = Array.from({ length: 5 }, () => take(key).ok);
    expect(allowed).toEqual([true, true, true, true, true]);

    const blocked = take(key);
    expect(blocked.ok).toBe(false);
    expect(blocked.retryAfter).toBeGreaterThan(0);
  });

  it("keeps separate clients independent", () => {
    for (let i = 0; i < 5; i++) take("noisy");
    expect(take("noisy").ok).toBe(false);
    expect(take("quiet").ok).toBe(true);
  });
});

describe("clientKey", () => {
  it("takes the first hop of x-forwarded-for, which is the real client", () => {
    const h = new Headers({ "x-forwarded-for": "203.0.113.9, 70.41.3.18, 150.172.238.178" });
    expect(clientKey(h)).toBe("203.0.113.9");
  });

  it("falls back to x-real-ip", () => {
    expect(clientKey(new Headers({ "x-real-ip": "198.51.100.7" }))).toBe("198.51.100.7");
  });

  it("has a defined value when no proxy headers are present", () => {
    expect(clientKey(new Headers())).toBe("local");
  });
});

/**
 * Deciding, in the browser and for free, when a page is worth sending.
 *
 * A frame is worth a check when something new has been written AND the hand
 * has stopped moving. Both are measured on small greyscale samples of the
 * video; nothing leaves the device until `step` says so.
 */

export const SAMPLE_W = 160;
export const SAMPLE_H = 120;

/** Grey-level difference that counts as a changed pixel, after exposure is evened out. */
const PIXEL = 16;
/** Above this share of pixels changing between samples, something is moving. */
const MOVING = 0.01;
/** One short written line changes roughly this share of the frame. */
const WRITTEN = 0.0015;
const STILL_MS = 1_800;
/**
 * Checks average no more than one per gap. After a quiet spell one extra may
 * follow straight away, so a line finished just after a check isn't kept waiting.
 */
const GAP_MS = 8_000;
/** Someone who never stops writing is still checked this often. */
const PATIENCE_MS = 20_000;

export function toGrey(rgba: Uint8ClampedArray): Uint8Array {
  const out = new Uint8Array(rgba.length / 4);
  for (let i = 0; i < out.length; i++) out[i] = (rgba[i * 4] * 77 + rgba[i * 4 + 1] * 150 + rgba[i * 4 + 2] * 29) >> 8;
  return out;
}

/** Share of pixels that differ, ignoring a uniform brightness shift (auto-exposure, a lamp). */
export function changed(a: Uint8Array, b: Uint8Array): number {
  let shift = 0;
  for (let i = 0; i < a.length; i++) shift += b[i] - a[i];
  shift /= a.length;
  let n = 0;
  for (let i = 0; i < a.length; i++) if (Math.abs(b[i] - a[i] - shift) > PIXEL) n++;
  return n / a.length;
}

export interface Watcher {
  /** Feed a sample; true means "check this page now". */
  step(sample: Uint8Array, now: number): boolean;
  /** Record that this page was sent, however that came about. */
  sent(sample: Uint8Array, now: number): void;
}

export function createWatcher(): Watcher {
  let last: Uint8Array | null = null;
  let checked: Uint8Array | null = null;
  let stillSince = 0;
  let sentAt = -Infinity;
  /** When the checks sent so far are paid off, at one per gap. */
  let due = -Infinity;
  let rested: number | null = null;
  return {
    step(sample, now) {
      if (!last || changed(last, sample) > MOVING) stillSince = now;
      last = sample;
      const still = now - stillSince >= STILL_MS;
      if (still || rested === null) rested = now;
      if (now < due - GAP_MS) return false;
      if (!still && now - Math.max(rested, sentAt) < PATIENCE_MS) return false;
      return !checked || changed(checked, sample) > WRITTEN;
    },
    sent(sample, now) {
      checked = sample;
      sentAt = now;
      due = Math.max(due, now) + GAP_MS;
    },
  };
}

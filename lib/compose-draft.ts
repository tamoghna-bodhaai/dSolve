import type { PreparedImage } from "./image";

/**
 * What the student has put into the composer but not yet turned into a
 * solution: the typed question, the instruction, which tab, and the photo.
 *
 * Kept in sessionStorage so it survives a quick look at /history, a reload,
 * or a failed solve, and is cleared only once a solve actually succeeds.
 * Session-scoped on purpose: a draft from yesterday is clutter, not help.
 */
export interface ComposeDraft {
  mode: "photo" | "text";
  text: string;
  instruction: string;
  image: PreparedImage | null;
}

const KEY = "dsolve.compose-draft";

export function loadDraft(): ComposeDraft | null {
  try {
    const raw = sessionStorage.getItem(KEY);
    if (!raw) return null;
    const d = JSON.parse(raw) as Partial<ComposeDraft>;
    return {
      mode: d.mode === "text" ? "text" : "photo",
      text: typeof d.text === "string" ? d.text : "",
      instruction: typeof d.instruction === "string" ? d.instruction : "",
      image: d.image && typeof d.image.dataUrl === "string" ? d.image : null,
    };
  } catch {
    return null;
  }
}

export function saveDraft(d: ComposeDraft) {
  const empty = !d.text.trim() && !d.instruction.trim() && !d.image;
  try {
    if (empty && d.mode === "photo") return sessionStorage.removeItem(KEY);
    sessionStorage.setItem(KEY, JSON.stringify(d));
  } catch {
    // A photo can exceed the storage quota. Keep the words rather than nothing.
    try {
      sessionStorage.setItem(KEY, JSON.stringify({ ...d, image: null }));
    } catch {
      /* storage blocked: drafts just don't persist */
    }
  }
}

export function clearDraft() {
  try {
    sessionStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}

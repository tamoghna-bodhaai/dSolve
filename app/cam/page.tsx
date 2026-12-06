import type { Metadata } from "next";
import { PhoneCamera } from "./PhoneCamera";

export const metadata: Metadata = { title: "dSolve camera", referrer: "no-referrer" };

/** Opened by scanning the code on a live session. Needs no sign-in. */
export default function Page() {
  return <PhoneCamera />;
}

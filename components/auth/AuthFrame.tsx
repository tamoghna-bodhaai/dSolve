import type { ReactNode } from "react";
import { AppHeader } from "@/components/AppHeader";

/** The shared page around Clerk's sign-in and sign-up cards. */
export function AuthFrame({ title, blurb, children }: { title: string; blurb: string; children: ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 pb-16 pt-6 sm:px-6 sm:pt-10">
      <AppHeader savedHref={null} account={false} homeHref="/" />
      <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 pb-16">
        <div>
          <h1 className="font-sans text-2xl font-semibold tracking-tight text-ink">{title}</h1>
          <p className="mt-1.5 font-sans text-sm text-ink-2">{blurb}</p>
        </div>
        {children}
      </div>
    </main>
  );
}

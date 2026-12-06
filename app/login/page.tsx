import type { Metadata } from "next";
import { AppHeader } from "@/components/AppHeader";
import { LoginForm } from "@/components/LoginForm";

export const metadata: Metadata = { title: "Sign in — dSolve" };

export default function LoginPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 pb-16 pt-6 sm:px-6 sm:pt-10">
      <AppHeader savedHref={null} account={false} />
      <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 pb-16">
        <div>
          <h1 className="font-sans text-2xl font-semibold tracking-tight text-ink">Sign in</h1>
          <p className="mt-1.5 font-sans text-sm text-ink-2">
            Your saved solutions, doubts and practice follow you to any device.
          </p>
        </div>
        <LoginForm mode="student" />
        <p className="font-sans text-xs text-ink-2">
          No code yet, or locked out? Ask whoever set up your account to send you a new one.
        </p>
      </div>
    </main>
  );
}

import type { Metadata } from "next";
import { AppHeader } from "@/components/AppHeader";
import { LoginForm } from "@/components/LoginForm";

export const metadata: Metadata = { title: "Admin — dSolve", robots: { index: false } };

export default function AdminLoginPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 pb-16 pt-6 sm:px-6 sm:pt-10">
      <AppHeader savedHref={null} account={false} />
      <div className="mx-auto flex w-full max-w-sm flex-1 flex-col justify-center gap-6 pb-16">
        <div>
          <p className="eyebrow mb-1">Admin</p>
          <h1 className="font-sans text-2xl font-semibold tracking-tight text-ink">Control room</h1>
        </div>
        <LoginForm mode="admin" />
      </div>
    </main>
  );
}

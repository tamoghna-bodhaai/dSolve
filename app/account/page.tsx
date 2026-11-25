import type { Metadata } from "next";
import { AccountSettings } from "@/components/AccountSettings";
import { AppHeader } from "@/components/AppHeader";

export const metadata: Metadata = { title: "Your account — dSolve" };

/** The student's own page: who they are, their credits, preferences, sign out. */
export default function AccountPage() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 pb-16 pt-6 sm:px-6 sm:pt-10">
      <AppHeader />
      <AccountSettings />
    </main>
  );
}

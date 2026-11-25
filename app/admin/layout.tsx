import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AdminShell } from "@/components/admin/AdminShell";
import { adminSession } from "@/lib/auth";

export const metadata: Metadata = { title: "dSolve", robots: { index: false, follow: false } };

/**
 * The admin panel is hidden, not just locked: unless the signed-in Clerk user
 * has publicMetadata.role = "admin", every /admin page answers a plain 404,
 * the same as any path that doesn't exist. The admin signs in through the
 * ordinary /sign-in page.
 */
export default async function AdminLayout({ children }: LayoutProps<"/admin">) {
  const session = await adminSession().catch(() => null);
  if (!session) notFound();
  return <AdminShell>{children}</AdminShell>;
}

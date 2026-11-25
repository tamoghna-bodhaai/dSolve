import { redirect } from "next/navigation";

/** The pre-Clerk sign-in URL. Old links and bookmarks land on Clerk's page. */
export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const next = (await searchParams).next;
  const target = typeof next === "string" && next.startsWith("/") && !next.startsWith("//") ? next : "";
  redirect(target ? `/sign-in?redirect_url=${encodeURIComponent(target)}` : "/sign-in");
}

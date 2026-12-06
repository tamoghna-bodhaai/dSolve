import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

/**
 * Optimistic sign-in redirect. Pages without a session cookie go to the
 * right login page; it does NOT validate the session — every API route does
 * that against Postgres (`requireUser` / `requireAdmin`), which is the real
 * gate. This only saves a signed-out visitor from a page full of 401s.
 *
 * API routes are left alone so they answer 401 as JSON/NDJSON instead of a
 * redirect the browser's fetch would follow into an HTML page.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;

  if (pathname.startsWith("/admin")) {
    if (pathname === "/admin/login" || request.cookies.has("ds_admin")) return NextResponse.next();
    return redirect(request, "/admin/login", pathname + search);
  }

  // A phone joining a live session as its camera carries a code, not a sign-in.
  if (pathname === "/login" || pathname === "/cam" || request.cookies.has("ds_session")) return NextResponse.next();
  return redirect(request, "/login", pathname + search);
}

function redirect(request: NextRequest, to: string, next: string) {
  const url = request.nextUrl.clone();
  url.pathname = to;
  url.search = next && next !== "/" ? `?next=${encodeURIComponent(next)}` : "";
  return NextResponse.redirect(url);
}

export const config = {
  // Everything except API routes, Next internals, dev-only pages and static files.
  matcher: ["/((?!api/|_next/|dev/|favicon.ico|.*\\.[a-zA-Z0-9]+$).*)"],
};

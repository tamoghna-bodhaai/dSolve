import { clerkMiddleware, createRouteMatcher } from "@clerk/nextjs/server";
import { NextResponse, type NextFetchEvent, type NextRequest } from "next/server";
import { canPreviewLandingWithoutClerk } from "@/lib/landing-preview";

/**
 * Clerk runs on every request (pages AND API routes — `auth()` only works on
 * routes the proxy ran on), then an optimistic sign-in redirect for pages.
 *
 * It is not the security gate: every API route calls `requireUser` /
 * `requireAdmin`, which also enforce dSolve's own rules (a paused student is
 * refused even with a valid Clerk session). This only saves a signed-out
 * visitor from a page full of 401s.
 */

const isPublicPage = createRouteMatcher(["/", "/sign-in(.*)", "/sign-up(.*)", "/login", "/dev(.*)"]);

const withClerk = clerkMiddleware(async (auth, request) => {
  const { pathname } = request.nextUrl;

  // API routes answer 401 as JSON/NDJSON themselves; a redirect would be
  // followed by fetch into an HTML page.
  if (pathname.startsWith("/api/")) return NextResponse.next();

  // Never redirect /admin anywhere: that would reveal the panel exists. The
  // admin layout checks the role itself and 404s everyone else.
  if (pathname === "/admin" || pathname.startsWith("/admin/")) return NextResponse.next();

  // The landing page used to live at /welcome; keep old links working.
  if (pathname === "/welcome") {
    const url = request.nextUrl.clone();
    url.pathname = "/";
    return NextResponse.redirect(url, 308);
  }

  if (isPublicPage(request)) return NextResponse.next();

  const { userId } = await auth();
  if (userId) return NextResponse.next();

  const url = request.nextUrl.clone();
  url.pathname = "/sign-in";
  url.search = `?redirect_url=${encodeURIComponent(pathname + request.nextUrl.search)}`;
  return NextResponse.redirect(url);
});

export default function proxy(request: NextRequest, event: NextFetchEvent) {
  if (request.nextUrl.pathname === "/" && canPreviewLandingWithoutClerk()) {
    return NextResponse.next();
  }
  return withClerk(request, event);
}

export const config = {
  matcher: [
    // Everything except Next internals, the PostHog relay (/ingest) and static files…
    "/((?!_next|ingest|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    // …and always API routes.
    "/(api|trpc)(.*)",
  ],
};

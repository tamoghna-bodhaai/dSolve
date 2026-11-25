/** Let the public landing demo run in local development before Clerk is configured. */
export function canPreviewLandingWithoutClerk() {
  return process.env.NODE_ENV === "development" &&
    !process.env.NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY &&
    !process.env.CLERK_SECRET_KEY;
}

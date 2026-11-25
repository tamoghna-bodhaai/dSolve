import { SignIn } from "@clerk/nextjs";
import type { Metadata } from "next";
import { AuthFrame } from "@/components/auth/AuthFrame";

export const metadata: Metadata = { title: "Sign in — dSolve" };

export default function SignInPage() {
  return (
    <AuthFrame title="Sign in" blurb="Your saved solutions, doubts and practice follow you to any device.">
      {/* Clerk honours ?redirect_url= (set by proxy.ts) before this fallback. */}
      <SignIn path="/sign-in" signUpUrl="/sign-up" fallbackRedirectUrl="/solve" />
    </AuthFrame>
  );
}

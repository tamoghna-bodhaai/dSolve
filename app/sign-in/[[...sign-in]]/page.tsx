import { SignIn } from "@clerk/nextjs";
import type { Metadata } from "next";
import { AuthFrame } from "@/components/auth/AuthFrame";

export const metadata: Metadata = { title: "Sign in — dSolve" };

export default function SignInPage() {
  return (
    <AuthFrame title="Sign in" blurb="Your saved solutions, doubts and practice follow you to any device.">
      <SignIn path="/sign-in" signUpUrl="/sign-up" />
    </AuthFrame>
  );
}

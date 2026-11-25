import { SignUp } from "@clerk/nextjs";
import type { Metadata } from "next";
import { AuthFrame } from "@/components/auth/AuthFrame";

export const metadata: Metadata = { title: "Create your account — dSolve" };

export default function SignUpPage() {
  return (
    <AuthFrame title="Create your account" blurb="Free credits to start. Photograph a question and get the full working.">
      <SignUp path="/sign-up" signInUrl="/sign-in" fallbackRedirectUrl="/solve" />
    </AuthFrame>
  );
}

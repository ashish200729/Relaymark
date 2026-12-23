import type { Metadata } from "next";
import { AuthPage } from "@/components/auth/auth-page";

export const metadata: Metadata = { title: "Sign in" };

// proxy.ts sends people who are already signed in to their dashboard.
export default function SignInPage() {
  return <AuthPage mode="sign-in" />;
}

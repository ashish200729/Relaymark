import Link from "next/link";
import { AuthForm } from "./auth-form";
import type { AuthMode } from "./check-credentials";

const copy = {
  "sign-in": { title: "Sign in to Relaymark", question: "New here?", other: "Create an account", href: "/sign-up" },
  "sign-up": { title: "Create your account", question: "Already have one?", other: "Sign in", href: "/sign-in" },
};

export function AuthPage({ mode }: { mode: AuthMode }) {
  const { title, question, other, href } = copy[mode];
  return (
    <div className="enter">
      <h1 className="text-[2rem]/[1.1] font-medium tracking-[-0.035em]">{title}</h1>
      <p className="mt-2.5 mb-8 text-soft-foreground">
        {question}{" "}
        <Link
          className="touch-target rounded-sm font-medium text-foreground underline decoration-control underline-offset-4 transition-colors duration-150 hover:decoration-foreground"
          href={href}
        >
          {other}
        </Link>
      </p>
      <AuthForm mode={mode} />
    </div>
  );
}

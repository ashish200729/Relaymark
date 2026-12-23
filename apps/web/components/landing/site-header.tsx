import { headers } from "next/headers";
import Link from "next/link";
import { Suspense } from "react";
import { ButtonLink } from "@/components/ui/button";
import { Logo } from "@/components/ui/logo";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { hasSessionCookie } from "@/lib/api";
import { sections } from "./links";

function SignInLinks() {
  return (
    <>
      <ButtonLink className="max-[24rem]:hidden" href="/sign-in" variant="ghost">
        Sign in
      </ButtonLink>
      <ButtonLink href="/sign-up" variant="primary">
        Sign up
      </ButtonLink>
    </>
  );
}

// A quick look at the cookie is enough to choose a link. The dashboard does the
// real check.
async function AccountLinks() {
  if (!hasSessionCookie((await headers()).get("cookie"))) return <SignInLinks />;
  return (
    <ButtonLink href="/dashboard" variant="primary">
      Dashboard
    </ButtonLink>
  );
}

export function SiteHeader() {
  return (
    <header className="relative z-20 mx-auto flex h-16 w-full max-w-6xl items-center justify-between px-5">
      <Link aria-label="Relaymark, home" className="touch-target inline-flex rounded-lg" href="/">
        <Logo />
      </Link>
      <div className="flex items-center gap-3 sm:gap-5">
        <nav aria-label="Main" className="flex gap-7 text-sm text-soft-foreground max-sm:hidden">
          {sections.map((section) => (
            <Link
              className="touch-target rounded-sm transition-colors duration-150 hover:text-foreground"
              href={section.href}
              key={section.href}
            >
              {section.label}
            </Link>
          ))}
        </nav>
        <div className="flex items-center gap-1.5">
          <ThemeToggle />
          <Suspense fallback={<SignInLinks />}>
            <AccountLinks />
          </Suspense>
        </div>
      </div>
    </header>
  );
}

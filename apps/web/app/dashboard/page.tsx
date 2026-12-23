import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AccountMenu } from "@/components/auth/account-menu";
import { EmptyState, RowsSkeleton } from "@/components/ui/feedback";
import { Logo } from "@/components/ui/logo";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { requireUser } from "@/lib/require-user";

export const metadata: Metadata = { title: "Events" };

async function Account() {
  const { email } = await requireUser();
  return <AccountMenu email={email} />;
}

async function Events() {
  await requireUser();
  return (
    <div className="rounded-2xl border bg-card">
      <EmptyState title="No events yet">
        Connecting Stripe, Shopify and GitHub is the next part we are building. Their events will be listed here.
      </EmptyState>
    </div>
  );
}

export default function DashboardPage() {
  return (
    <>
      <header className="border-b">
        <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-5">
          <Link aria-label="Relaymark, events" className="touch-target inline-flex shrink-0 rounded-lg" href="/dashboard">
            <Logo />
          </Link>
          <div className="-mr-2.25 flex min-w-0 items-center gap-1">
            <Suspense>
              <Account />
            </Suspense>
            <ThemeToggle />
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 pt-10 pb-20 sm:pt-14">
        <h1 className="mb-6 text-3xl font-medium tracking-[-0.03em]">Events</h1>
        <Suspense fallback={<RowsSkeleton label="Loading events" />}>
          <Events />
        </Suspense>
      </main>
    </>
  );
}

import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AccountMenu } from "@/components/auth/account-menu";
import { RouteMap } from "@/components/events/route-map";
import { getSourceName } from "@/components/events/source-kinds";
import { ButtonLink } from "@/components/ui/button";
import { Alert, EmptyState, RowsSkeleton } from "@/components/ui/feedback";
import { Logo } from "@/components/ui/logo";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { formatCount } from "@/lib/format";
import { requireSetup, requireUser } from "@/lib/require-user";

export const metadata: Metadata = { title: "Events" };

const list = new Intl.ListFormat("en");

async function Account() {
  const { email } = await requireUser();
  return <AccountMenu email={email} />;
}

async function Events() {
  const { project, sources, app } = await requireSetup();
  const waiting = sources.filter(({ isConnected }) => !isConnected);

  return (
    <div className="flex flex-col gap-5">
      {waiting.length > 0 && (
        <Alert
          action={
            <ButtonLink fullLoad href="/setup/connect" size="sm">
              Finish connecting
            </ButtonLink>
          }
          title={`${formatCount(waiting.length, "source")} not connected`}
          tone="attention"
        >
          Still to connect: {list.format(waiting.map(getSourceName))}.
        </Alert>
      )}
      <div className="grid grid-cols-1 items-start gap-5 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="rounded-2xl border bg-card lg:py-12">
          <EmptyState title="No events yet">
            Receiving and delivering events is the next part we are building. They will be listed here.
          </EmptyState>
        </div>
        <section aria-label="Your setup" className="rounded-2xl border bg-card p-6">
          <RouteMap app={app ? { name: app.name, isReady: true } : undefined} projectName={project?.name ?? ""} sources={sources} />
          <div className="mt-6 flex items-center justify-between gap-3 border-t pt-4">
            <p className="min-w-0 truncate text-ui text-muted-foreground">{app?.url ?? "Our test app"}</p>
            <ButtonLink fullLoad href="/setup/app" size="sm">
              Edit app
            </ButtonLink>
          </div>
        </section>
      </div>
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

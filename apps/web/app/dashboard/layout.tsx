import { cookies } from "next/headers";
import { Suspense, type ReactNode } from "react";
import { DashboardSkeleton } from "@/components/dashboard/page";
import { getThisMinute } from "@/components/dashboard/sample-events";
import { Sidebar } from "@/components/dashboard/sidebar";
import { SamplesProvider } from "@/components/dashboard/workspace/samples";
import { ReplayBar, ReplayProvider } from "@/components/recovery/replays";
import { WorkspaceProvider } from "@/components/dashboard/workspace/workspace";
import { requireConnections, requireSetup, requireUser } from "@/lib/require-user";
import { readOrder, SECTION_ORDER_COOKIE, SOURCE_ORDER_COOKIE } from "@/lib/source-order";

async function LoadedDashboard({ children }: { children: ReactNode }) {
  const [{ email }, { project }, connections, saved] = await Promise.all([
    requireUser(),
    requireSetup(),
    requireConnections(),
    cookies(),
  ]);
  return (
    <WorkspaceProvider
      connections={connections}
      email={email}
      projectName={project?.name ?? "Project"}
      sourceOrder={readOrder(saved.get(SOURCE_ORDER_COOKIE)?.value)}
    >
      <Sidebar sectionOrder={readOrder(saved.get(SECTION_ORDER_COOKIE)?.value)} />
      <SamplesProvider now={getThisMinute()}>
        {/* The page is a sheet laid on the background, and only the sheet scrolls. */}
        <main
          className="flex min-w-0 flex-1 flex-col bg-card lg:relative lg:my-2 lg:mr-2 lg:overflow-hidden lg:rounded-2xl lg:border"
          id="content"
          tabIndex={-1}
        >
          <ReplayProvider>
            {children}
            <ReplayBar />
          </ReplayProvider>
        </main>
      </SamplesProvider>
    </WorkspaceProvider>
  );
}

export default function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  return (
    <div className="flex flex-1 lg:h-dvh lg:flex-none lg:overflow-hidden">
      <a
        className="fixed top-3 left-3 z-30 -translate-y-20 rounded-control bg-primary px-3.5 py-2 text-sm font-medium text-primary-foreground focus:translate-y-0"
        href="#content"
      >
        Skip to the page
      </a>
      <Suspense fallback={<DashboardSkeleton />}>
        <LoadedDashboard>{children}</LoadedDashboard>
      </Suspense>
    </div>
  );
}

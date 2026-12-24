import type { Metadata } from "next";
import { Suspense } from "react";
import { SourcePage } from "@/components/dashboard/source-page";
import { DashboardPage } from "@/components/dashboard/page";

export const metadata: Metadata = { title: "Sources" };

export default function Page({ params }: PageProps<"/dashboard/sources/[id]">) {
  return (
    <Suspense fallback={<DashboardPage isReal title="Sources">{null}</DashboardPage>}>
      <SourcePage params={params} />
    </Suspense>
  );
}

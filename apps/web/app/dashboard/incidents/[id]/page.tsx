import type { Metadata } from "next";
import { Suspense } from "react";
import { IncidentPage } from "@/components/dashboard/incidents";
import { DashboardPage } from "@/components/dashboard/page";

export const metadata: Metadata = { title: "Incidents" };

export default function Page({ params }: PageProps<"/dashboard/incidents/[id]">) {
  return (
    <Suspense fallback={<DashboardPage title="Incidents">{null}</DashboardPage>}>
      <IncidentPage params={params} />
    </Suspense>
  );
}

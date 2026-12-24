import type { Metadata } from "next";
import { Incidents } from "@/components/dashboard/incidents";
import { DashboardPage } from "@/components/dashboard/page";

export const metadata: Metadata = { title: "Incidents" };

export default function IncidentsPage() {
  return (
    <DashboardPage title="Incidents">
      <Incidents />
    </DashboardPage>
  );
}

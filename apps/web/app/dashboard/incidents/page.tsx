import type { Metadata } from "next";
import { Incidents } from "@/components/dashboard/incidents";
import { DashboardPage } from "@/components/dashboard/page";

export const metadata: Metadata = { title: "Incidents" };

export default function IncidentsPage() {
  return (
    <DashboardPage isSample title="Incidents">
      <Incidents />
    </DashboardPage>
  );
}

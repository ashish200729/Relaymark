import type { Metadata } from "next";
import { Destinations } from "@/components/dashboard/destinations";
import { DashboardPage } from "@/components/dashboard/page";

export const metadata: Metadata = { title: "Destinations" };

export default function DestinationsPage() {
  return (
    <DashboardPage isReal title="Destinations">
      <Destinations />
    </DashboardPage>
  );
}

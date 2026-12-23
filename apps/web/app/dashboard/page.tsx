import type { Metadata } from "next";
import { Overview } from "@/components/dashboard/overview";
import { DashboardPage } from "@/components/dashboard/page";

export const metadata: Metadata = { title: "Overview" };

export default function OverviewPage() {
  return (
    <DashboardPage title="Overview">
      <Overview />
    </DashboardPage>
  );
}

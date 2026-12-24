import type { Metadata } from "next";
import { Sources } from "@/components/dashboard/sources";
import { DashboardPage } from "@/components/dashboard/page";

export const metadata: Metadata = { title: "Sources" };

export default function SourcesPage() {
  return (
    <DashboardPage isReal title="Sources">
      <Sources />
    </DashboardPage>
  );
}

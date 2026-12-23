import type { Metadata } from "next";
import { DashboardPage } from "@/components/dashboard/page";
import { Settings } from "@/components/dashboard/settings";

export const metadata: Metadata = { title: "Settings" };

export default function SettingsPage() {
  return (
    <DashboardPage isReal title="Settings">
      <Settings />
    </DashboardPage>
  );
}

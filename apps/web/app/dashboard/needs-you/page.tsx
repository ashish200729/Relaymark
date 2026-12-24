import type { Metadata } from "next";
import { NeedsYou } from "@/components/recovery/needs-you";
import { DashboardPage } from "@/components/dashboard/page";

export const metadata: Metadata = { title: "Needs you" };

export default function NeedsYouPage() {
  return (
    <DashboardPage title="Needs you">
      <NeedsYou />
    </DashboardPage>
  );
}

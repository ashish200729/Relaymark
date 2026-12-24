import type { Metadata } from "next";
import { Playground } from "@/components/dashboard/playground";
import { DashboardPage } from "@/components/dashboard/page";

export const metadata: Metadata = { title: "Playground" };

export default function PlaygroundPage() {
  return (
    <DashboardPage isSample title="Playground">
      <Playground />
    </DashboardPage>
  );
}

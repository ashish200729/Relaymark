import type { Metadata } from "next";
import { Suspense } from "react";
import { EventList } from "@/components/dashboard/event-list";
import { DashboardPage } from "@/components/dashboard/page";

export const metadata: Metadata = { title: "Events" };

export default function EventsPage() {
  return (
    <Suspense fallback={<DashboardPage title="Events">{null}</DashboardPage>}>
      <EventList />
    </Suspense>
  );
}

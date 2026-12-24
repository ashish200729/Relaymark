import type { Metadata } from "next";
import { Suspense } from "react";
import { DestinationPage } from "@/components/dashboard/destination-page";
import { DashboardPage } from "@/components/dashboard/page";

export const metadata: Metadata = { title: "Destinations" };

export default function Page({ params }: PageProps<"/dashboard/destinations/[id]">) {
  return (
    <Suspense fallback={<DashboardPage isReal title="Destinations">{null}</DashboardPage>}>
      <DestinationPage params={params} />
    </Suspense>
  );
}

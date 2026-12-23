import type { Metadata } from "next";
import { AppStep } from "@/components/setup/app-step";

export const metadata: Metadata = { title: "Add your app" };

export default function AppPage() {
  return <AppStep />;
}

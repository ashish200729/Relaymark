import type { Metadata } from "next";
import { SourcesStep } from "@/components/setup/sources-step";

export const metadata: Metadata = { title: "Choose your sources" };

export default function SourcesPage() {
  return <SourcesStep />;
}

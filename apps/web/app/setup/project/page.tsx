import type { Metadata } from "next";
import { ProjectStep } from "@/components/setup/project-step";

export const metadata: Metadata = { title: "Name your project" };

export default function ProjectPage() {
  return <ProjectStep />;
}

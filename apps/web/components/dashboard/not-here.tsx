import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/feedback";
import { DashboardPage } from "./page";

export function NotHere({ title, href, label }: { title: string; href: string; label: string }) {
  return (
    <DashboardPage title="Not found">
      <EmptyState action={<ButtonLink href={href}>{label}</ButtonLink>} title={title}>
        It may have been removed, or it was a sample from an earlier visit.
      </EmptyState>
    </DashboardPage>
  );
}

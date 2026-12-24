import { ButtonLink } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/feedback";
import { DashboardPage } from "./page";

export function NotHere({ title, href, label }: { title: string; href: string; label: string }) {
  return (
    <DashboardPage title="Not found">
      <EmptyState action={<ButtonLink href={href}>{label}</ButtonLink>} title={title}>
        It may have been deleted, or the link is not complete.
      </EmptyState>
    </DashboardPage>
  );
}

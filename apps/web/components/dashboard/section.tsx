import type { ReactNode } from "react";

interface SectionProps {
  title: string;
  note: ReactNode;
  children: ReactNode;
}

// One thing that can be changed: what it means on the left, its control on the right.
export function Section({ title, note, children }: SectionProps) {
  return (
    <section aria-label={title} className="grid gap-4 border-t py-7 md:grid-cols-[minmax(0,1fr)_minmax(0,28rem)] md:gap-10">
      <div>
        <h2 className="text-sm font-medium">{title}</h2>
        <div className="mt-0.5 max-w-[52ch] text-ui text-pretty text-muted-foreground">{note}</div>
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

import type { ReactNode } from "react";

interface DetailsListProps {
  items: { label: string; value: ReactNode }[];
}

export function DetailsList({ items }: DetailsListProps) {
  return (
    <dl className="divide-y text-sm">
      {items.map((item) => (
        <div className="grid gap-x-4 gap-y-0.5 py-2.5 sm:grid-cols-[8rem_1fr]" key={item.label}>
          <dt className="text-muted-foreground">{item.label}</dt>
          <dd className="min-w-0 wrap-anywhere">{item.value ?? <span className="text-muted-foreground">None</span>}</dd>
        </div>
      ))}
    </dl>
  );
}

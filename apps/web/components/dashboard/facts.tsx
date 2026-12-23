import type { ReactNode } from "react";

// A few short facts in one row, for the top of a page about one thing.
export function Facts({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="mt-8 grid grid-cols-2 gap-y-5 border-y py-5 md:flex">
      {items.map(({ label, value }) => (
        <div className="min-w-0 pr-4 md:flex-1 md:border-l md:pl-5 md:first:border-l-0 md:first:pl-0" key={label}>
          <dt className="text-xs text-muted-foreground">{label}</dt>
          <dd className="mt-1 truncate font-medium tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

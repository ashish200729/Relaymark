import type { ComponentProps } from "react";
import { cx } from "@/lib/cx";

export function Table({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <table aria-label={label} className="w-full table-fixed border-collapse text-sm">
        {children}
      </table>
    </div>
  );
}

export function Th({ className, ...props }: ComponentProps<"th">) {
  return (
    <th
      scope="col"
      {...props}
      className={cx("h-9 px-3 text-left text-xs font-medium text-muted-foreground", className)}
    />
  );
}

export function Row({ selected = false, className, ...props }: ComponentProps<"tr"> & { selected?: boolean }) {
  return (
    <tr
      {...props}
      className={cx("border-t transition-colors duration-100", selected ? "bg-muted" : "hover:bg-background", className)}
    />
  );
}

export function Td({ className, ...props }: ComponentProps<"td">) {
  return <td {...props} className={cx("h-11 px-3 py-1.5 align-middle", className)} />;
}

import { cx } from "@/lib/cx";

export function ProjectMark({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cx(
        "grid size-6 shrink-0 place-items-center rounded-md bg-primary text-xs font-medium text-primary-foreground uppercase",
        className,
      )}
    >
      {[...name.trim()][0]}
    </span>
  );
}

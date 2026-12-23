"use client";

import { useId } from "react";
import { cx } from "@/lib/cx";
import { formatNumber } from "@/lib/format";
import { useSlidingIndicator } from "@/lib/use-sliding-indicator";

interface FilterPillsProps<Value extends string> {
  label: string;
  options: readonly { value: Value; label: string; count: number }[];
  value: Value;
  onChange: (value: Value) => void;
}

export function FilterPills<Value extends string>({ label, options, value, onChange }: FilterPillsProps<Value>) {
  const name = useId();
  const track = useSlidingIndicator<HTMLDivElement>(value);

  return (
    <div
      aria-label={label}
      className="group/pills relative -m-1 flex max-w-full gap-1 overflow-x-auto p-1 [scrollbar-width:none]"
      ref={track}
      role="radiogroup"
    >
      <span
        aria-hidden="true"
        className="absolute top-1 left-0 h-8 w-(--indicator-width) translate-x-(--indicator-x) rounded-lg bg-accent ease-spring group-data-ready/pills:transition-[translate,width] group-data-ready/pills:duration-[420ms]"
      />
      {options.map((option) => (
        <label
          className={cx(
            "relative flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-lg px-2.5 text-ui font-medium transition duration-200 ease-out active:scale-[0.96]",
            "has-focus-visible:outline-2 has-focus-visible:outline-foreground",
            option.value === value ? "text-foreground" : "text-muted-foreground hover:text-foreground",
          )}
          data-selected={option.value === value}
          key={option.value}
        >
          <input
            checked={option.value === value}
            className="sr-only"
            name={name}
            onChange={() => onChange(option.value)}
            type="radio"
          />
          {option.label}
          <span className="font-normal text-muted-foreground tabular-nums">{formatNumber(option.count)}</span>
        </label>
      ))}
    </div>
  );
}

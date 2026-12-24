"use client";

import { useId } from "react";
import { cx } from "@/lib/cx";

interface SegmentedProps<Value extends string> {
  label: string;
  options: readonly { value: Value; label: string }[];
  value: Value;
  onChange: (value: Value) => void;
  // As wide as the space it is in.
  isWide?: boolean;
}

export function Segmented<Value extends string>({ label, options, value, onChange, isWide = false }: SegmentedProps<Value>) {
  const name = useId();
  const index = options.findIndex((option) => option.value === value);

  return (
    <div
      aria-label={label}
      className={cx("relative auto-cols-fr grid-flow-col rounded-control bg-muted p-0.5", isWide ? "grid" : "inline-grid")}
      role="radiogroup"
    >
      <span
        aria-hidden="true"
        className="absolute inset-y-0.5 left-0.5 rounded-lg bg-raised shadow-[0_0_0_1px_var(--border),0_1px_2px_var(--key-soft-drop)] transition-transform duration-[420ms] ease-spring"
        style={{ width: `calc((100% - 4px) / ${options.length})`, transform: `translateX(${index * 100}%)` }}
      />
      {options.map((option) => (
        <label
          className={cx(
            "relative flex h-8 cursor-pointer items-center justify-center rounded-lg px-3 text-ui font-medium transition duration-200 ease-out active:scale-[0.96]",
            "has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-foreground",
            // As high as a finger needs, without looking it.
            "pointer-coarse:after:absolute pointer-coarse:after:inset-x-0 pointer-coarse:after:-inset-y-1.5",
            option.value === value ? "text-foreground" : "text-muted-foreground hover:text-foreground",
          )}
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
        </label>
      ))}
    </div>
  );
}

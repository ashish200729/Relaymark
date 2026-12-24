"use client";

import type { ReactNode } from "react";
import { cx } from "@/lib/cx";
import { DrawnCheck, Icon } from "./icon";

interface CheckboxProps {
  checked: boolean;
  // Some, but not all, of the items this checkbox controls are selected.
  indeterminate?: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  hideLabel?: boolean;
  disabled?: boolean;
}

export function Checkbox({
  checked,
  indeterminate = false,
  onChange,
  label,
  hideLabel = false,
  disabled = false,
}: CheckboxProps) {
  return (
    <label
      className={cx(
        "group/check touch-target inline-flex min-h-6 items-center gap-2 text-sm",
        disabled ? "text-muted-foreground" : "cursor-pointer",
      )}
    >
      <span className="relative flex size-4 shrink-0 transition-transform duration-300 ease-spring group-active/check:scale-[0.88] group-active/check:duration-75">
        <input
          checked={checked}
          className="peer size-4 cursor-[inherit] appearance-none rounded-[5px] border border-control bg-card transition-colors duration-150 checked:border-primary checked:bg-primary indeterminate:border-primary indeterminate:bg-primary disabled:border-border-strong disabled:bg-muted"
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked)}
          ref={(input) => {
            if (input) input.indeterminate = indeterminate;
          }}
          type="checkbox"
        />
        <span
          className={cx(
            "pointer-events-none absolute inset-0 grid place-items-center",
            disabled ? "text-muted-foreground" : "text-primary-foreground",
          )}
        >
          {indeterminate ? <Icon name="minus" size={13} /> : <DrawnCheck drawn={checked} size={13} />}
        </span>
      </span>
      <span className={cx(hideLabel && "sr-only")}>{label}</span>
    </label>
  );
}

interface SwitchProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: ReactNode;
  disabled?: boolean;
}

export function Switch({ checked, onChange, label, description, disabled = false }: SwitchProps) {
  return (
    <label className={cx("group/switch flex items-center justify-between gap-6 pointer-coarse:min-h-11", !disabled && "cursor-pointer")}>
      <span>
        <span className={cx("block text-sm font-medium", disabled && "text-muted-foreground")}>{label}</span>
        {description && <span className="block text-ui text-muted-foreground">{description}</span>}
      </span>
      <span className="relative flex shrink-0">
        <input
          checked={checked}
          className="peer h-5 w-9 cursor-[inherit] appearance-none rounded-full bg-control shadow-[inset_0_1px_2px_var(--key-soft-shade)] transition-colors duration-200 checked:bg-primary disabled:bg-border-strong"
          disabled={disabled}
          onChange={(event) => onChange(event.target.checked)}
          role="switch"
          type="checkbox"
        />
        <span className="pointer-events-none absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-card shadow-[0_1px_2px_var(--key-drop)] transition-[translate,width] duration-[380ms] ease-spring peer-checked:translate-x-4 peer-checked:bg-primary-foreground group-active/switch:peer-enabled:w-5 group-active/switch:peer-enabled:duration-100 group-active/switch:peer-checked:peer-enabled:translate-x-3" />
      </span>
    </label>
  );
}

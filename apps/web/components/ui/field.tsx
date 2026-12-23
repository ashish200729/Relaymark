"use client";

import { createContext, useContext, useId, type ComponentProps, type ReactNode } from "react";
import { cx } from "@/lib/cx";
import { Icon } from "./icon";

interface FieldContextValue {
  id: string;
  messageId: string | undefined;
  invalid: boolean;
}

const FieldContext = createContext<FieldContextValue | null>(null);

// Connects a control to the label, hint and error of the Field around it.
function useFieldProps() {
  const field = useContext(FieldContext);
  if (!field) return {};
  return {
    id: field.id,
    "aria-describedby": field.messageId,
    "aria-invalid": field.invalid || undefined,
  };
}

interface FieldProps {
  label: string;
  hint?: string;
  error?: string;
  optional?: boolean;
  children: ReactNode;
}

export function Field({ label, hint, error, optional = false, children }: FieldProps) {
  const id = useId();
  const message = error ?? hint;
  const messageId = message ? `${id}-message` : undefined;

  return (
    <FieldContext value={{ id, messageId, invalid: Boolean(error) }}>
      <div className="flex flex-col gap-1.5">
        <div className="flex items-baseline justify-between gap-3 text-sm">
          <label className="font-medium" htmlFor={id}>
            {label}
          </label>
          {optional && <span className="text-ui text-muted-foreground">Optional</span>}
        </div>
        {children}
        {message && (
          <p
            className={cx("flex gap-1 text-ui", error ? "text-attention" : "text-muted-foreground")}
            id={messageId}
          >
            {error && <Icon className="mt-0.5 shrink-0" name="alert" />}
            {message}
          </p>
        )}
      </div>
    </FieldContext>
  );
}

// 16px text on phones stops iOS from zooming in when the field gets focus.
const control =
  "w-full rounded-control border border-border-strong bg-card text-base transition-[border-color,box-shadow] duration-200 ease-out placeholder:text-muted-foreground hover:border-control focus:border-foreground focus:ring-3 focus:ring-foreground/10 focus:outline-none aria-invalid:border-attention aria-invalid:focus:ring-attention/15 disabled:pointer-events-none disabled:bg-muted disabled:text-muted-foreground sm:text-sm";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input {...useFieldProps()} {...props} className={cx(control, "h-10 px-3 sm:h-9", className)} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return (
    <textarea
      rows={3}
      {...useFieldProps()}
      {...props}
      className={cx(control, "field-sizing-content max-h-80 min-h-20 px-3 py-2", className)}
    />
  );
}

export function Select({ className, children, ...props }: ComponentProps<"select">) {
  return (
    <div className={cx("relative", className)}>
      <select
        {...useFieldProps()}
        {...props}
        className={cx(control, "h-10 cursor-pointer appearance-none truncate pr-9 pl-3 sm:h-9")}
      >
        {children}
      </select>
      <Icon
        className="pointer-events-none absolute top-1/2 right-3 -translate-y-1/2 text-muted-foreground"
        name="chevronDown"
      />
    </div>
  );
}

interface SearchInputProps {
  label: string;
  placeholder?: string;
  value: string;
  onChange: (value: string) => void;
  className?: string;
}

export function SearchInput({ label, placeholder, value, onChange, className }: SearchInputProps) {
  return (
    <div className={cx("relative", className)}>
      <Icon
        className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-muted-foreground"
        name="search"
      />
      <input
        aria-label={label}
        className={cx(control, "h-10 px-9 sm:h-9 [&::-webkit-search-cancel-button]:hidden")}
        onChange={(event) => onChange(event.target.value)}
        onKeyDown={(event) => event.key === "Escape" && onChange("")}
        placeholder={placeholder}
        type="search"
        value={value}
      />
      {value && (
        <button
          aria-label="Clear search"
          className="absolute top-1/2 right-1.5 flex size-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition duration-200 ease-out hover:bg-accent hover:text-foreground active:scale-90"
          onClick={() => onChange("")}
          type="button"
        >
          <Icon name="close" size={14} />
        </button>
      )}
    </div>
  );
}

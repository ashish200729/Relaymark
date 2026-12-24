"use client";

import { createContext, useContext, useId, useState, type ComponentProps, type ReactNode } from "react";
import { cx } from "@/lib/cx";
import { Icon } from "./icon";
import { Reveal } from "./reveal";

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
  // For when the words beside it already say the same.
  hidesLabel?: boolean;
  children: ReactNode;
}

export function Field({ label, hint, error, optional = false, hidesLabel = false, children }: FieldProps) {
  const id = useId();
  const message = error ?? hint;
  const messageId = message ? `${id}-message` : undefined;

  return (
    <FieldContext value={{ id, messageId, invalid: Boolean(error) }}>
      <div>
        <div className={cx("mb-1.5 flex items-baseline justify-between gap-3 text-sm", hidesLabel && "sr-only")}>
          <label className="font-medium" htmlFor={id}>
            {label}
          </label>
          {optional && <span className="text-ui text-muted-foreground">Optional</span>}
        </div>
        {children}
        <Reveal>
          {message && (
            <p
              className={cx(
                "flex gap-1 pt-1.5 text-ui transition-opacity delay-75 duration-300 ease-out starting:opacity-0",
                error ? "text-attention" : "text-muted-foreground",
              )}
              id={messageId}
              // Fades in once for each kind of message, not each time its words change.
              key={error ? "error" : "hint"}
            >
              {error && <Icon className="mt-0.5 shrink-0" name="alert" />}
              {message}
            </p>
          )}
        </Reveal>
      </div>
    </FieldContext>
  );
}

// 16px text on phones stops iOS from zooming in when the field gets focus. The
// "autofill" part covers the blue that browsers paint on fields they filled in.
const control =
  "w-full rounded-control border border-border-strong bg-card text-base transition-[border-color,box-shadow] duration-200 ease-out placeholder:text-muted-foreground hover:border-control focus:border-control focus:ring-3 focus:ring-foreground/10 focus:outline-none aria-invalid:border-attention aria-invalid:focus:ring-attention/15 disabled:pointer-events-none disabled:bg-muted disabled:text-muted-foreground autofill:inset-shadow-[0_0_0_3rem_var(--card)] autofill:transition-none autofill:[-webkit-text-fill-color:var(--foreground)] sm:text-sm";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input {...useFieldProps()} {...props} className={cx(control, "h-10 px-3 sm:h-9", className)} />;
}

// It can show what was typed. Pasting and password managers work as usual.
export function PasswordInput({ className, ...props }: ComponentProps<"input">) {
  const [isShown, setIsShown] = useState(false);
  return (
    <div className="relative">
      <Input
        autoCapitalize="none"
        spellCheck={false}
        {...props}
        className={cx("pr-11", className)}
        type={isShown ? "text" : "password"}
      />
      <button
        aria-label="Show password"
        aria-pressed={isShown}
        className="touch-target absolute! top-1/2 right-2 flex size-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition duration-200 ease-out hover:bg-accent hover:text-foreground active:scale-90"
        onClick={() => setIsShown(!isShown)}
        type="button"
      >
        <Icon name={isShown ? "eyeOff" : "eye"} />
      </button>
    </div>
  );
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

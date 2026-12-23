import Link from "next/link";
import type { ComponentProps, MouseEvent, ReactNode } from "react";
import { cx } from "@/lib/cx";
import { DrawnCheck, Icon, RelayDot, type IconName } from "./icon";
import { Tooltip } from "./tooltip";

const sizes = {
  sm: "h-7 rounded-lg px-2.5 text-ui",
  md: "h-9 rounded-control px-3.5 text-sm",
  // As tall as an Input on every screen, for the buttons of a form.
  field: "h-10 rounded-control px-4 text-sm sm:h-9",
  // For one action on a page with large text, such as the home page.
  lg: "h-11 rounded-xl px-5 text-base",
};

// The gap around the well is the same on three sides, and its corners follow
// the button's: inner radius = outer radius - gap.
const wells: Partial<Record<ButtonSize, { button: string; well: string }>> = {
  md: { button: "gap-2 pl-1.25", well: "size-6.5 rounded-[5px]" },
  lg: { button: "gap-2.5 pl-1.5", well: "size-8 rounded-md" },
};

const squareSizes = { sm: "size-7 rounded-lg", md: "size-9 rounded-control", lg: "size-11 rounded-xl" };

export type ButtonVariant = "primary" | "secondary" | "ghost" | "danger" | "inverse" | "inverseGhost";
export type ButtonSize = keyof typeof sizes;
export type ButtonState = "idle" | "busy" | "done";

const order: ButtonState[] = ["idle", "busy", "done"];

interface LayersProps {
  state: ButtonState;
  contents: Partial<Record<ButtonState, ReactNode>>;
}

function Layers({ state, contents }: LayersProps) {
  const current = order.indexOf(state);
  return (
    <span className="button-layers">
      {order.map((layer, index) => {
        const content = contents[layer];
        if (!content) return null;
        const place = index === current ? "current" : index < current ? "before" : "after";
        return (
          <span className="button-layer" data-place={place} key={layer}>
            {content}
          </span>
        );
      })}
    </span>
  );
}

interface ButtonProps extends ComponentProps<"button"> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: IconName;
  // Set "done" only once the server has confirmed. Clicks are ignored while busy.
  state?: ButtonState;
  busyLabel?: string;
  doneLabel?: string;
}

export function Button({
  variant = "secondary",
  size = "md",
  icon,
  state = "idle",
  busyLabel,
  doneLabel,
  className,
  children,
  onClick,
  ...props
}: ButtonProps) {
  function handleClick(event: MouseEvent<HTMLButtonElement>) {
    if (state === "busy") event.preventDefault();
    else onClick?.(event);
  }

  const iconSize = size === "sm" ? 14 : 16;
  const well = icon && variant !== "ghost" ? wells[size] : undefined;
  const marks = {
    idle: icon && <Icon name={icon} size={iconSize} />,
    busy: busyLabel && <RelayDot size={iconSize} />,
    done: doneLabel && <DrawnCheck drawn={state === "done"} size={iconSize} />,
  };

  // Every label is always laid out, so the button is as wide as its longest one
  // and never jumps between states.
  return (
    <button
      type="button"
      {...props}
      aria-busy={state === "busy" || undefined}
      className={cx("button touch-target", sizes[size], well?.button, className)}
      data-state={state}
      data-variant={variant}
      onClick={handleClick}
    >
      {well && (
        <span className={cx("button-well", well.well)}>
          <Layers contents={marks} state={state} />
        </span>
      )}
      <Layers
        contents={{
          idle: (
            <>
              {!well && marks.idle}
              {children}
            </>
          ),
          busy: busyLabel && (
            <>
              {!well && marks.busy}
              {busyLabel}
            </>
          ),
          done: doneLabel && (
            <>
              {!well && marks.done}
              {doneLabel}
            </>
          ),
        }}
        state={state}
      />
    </button>
  );
}

interface ButtonLinkProps extends Omit<ComponentProps<typeof Link>, "href"> {
  href: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  // Loads the page from the server, without anything the router remembers.
  fullLoad?: boolean;
}

// Looks like a button, but goes to another page.
export function ButtonLink({ variant = "secondary", size = "md", fullLoad = false, className, ...props }: ButtonLinkProps) {
  const Anchor = fullLoad ? "a" : Link;
  return (
    <Anchor
      {...props}
      className={cx("button touch-target", sizes[size], className)}
      data-state="idle"
      data-variant={variant}
    />
  );
}

interface IconButtonProps extends Omit<ComponentProps<"button">, "children"> {
  icon: IconName;
  label: string;
  variant?: ButtonVariant;
  size?: keyof typeof squareSizes;
}

export function IconButton({ icon, label, variant = "ghost", size = "md", className, ...props }: IconButtonProps) {
  return (
    <Tooltip text={label}>
      <button
        type="button"
        {...props}
        aria-label={label}
        className={cx("button touch-target", squareSizes[size], className)}
        data-state="idle"
        data-variant={variant}
      >
        <Icon name={icon} />
      </button>
    </Tooltip>
  );
}

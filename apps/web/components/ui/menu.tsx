"use client";

import { Fragment, useId, useRef, type KeyboardEvent, type ReactNode, type ToggleEvent } from "react";
import { cx } from "@/lib/cx";
import { Icon, type IconName } from "./icon";

const GAP = 6;
const PADDING = 8;
const HEADING_HEIGHT = 28;
const LINE_HEIGHT = 9;
// Rows are taller for a finger. The class names below match these.
const heights = { row: 32, detail: 44, finger: 44 };

export interface MenuItem {
  label: string;
  icon?: IconName;
  // Instead of an icon, such as a project's own mark.
  mark?: ReactNode;
  // A second, quieter line.
  detail?: string;
  tone?: "danger";
  // A short note at the end, such as why it cannot be chosen.
  hint?: string;
  checked?: boolean;
  disabled?: boolean;
  // Draws a line above, to start a new group.
  startsGroup?: boolean;
  onSelect?: () => void;
}

interface TriggerProps {
  popoverTarget: string;
  "aria-haspopup": "menu";
}

interface MenuProps {
  label: string;
  // Shown above the items.
  heading?: ReactNode;
  items: MenuItem[];
  align?: "start" | "end";
  // Exactly as wide as its button, or as the element around it that is marked
  // with data-menu-width.
  isFitted?: boolean;
  trigger: (props: TriggerProps) => ReactNode;
}

export function Menu({ label, heading, items, align = "end", isFitted = false, trigger }: MenuProps) {
  const id = useId();
  const menu = useRef<HTMLDivElement>(null);

  const getItems = () => [...(menu.current?.querySelectorAll<HTMLElement>("[role^=menuitem]") ?? [])];

  function getHeight(): number {
    const isFinger = matchMedia("(pointer: coarse)").matches;
    const rows = items.map(
      ({ detail, startsGroup }) =>
        (isFinger ? heights.finger : detail ? heights.detail : heights.row) + (startsGroup ? LINE_HEIGHT : 0),
    );
    return rows.reduce((sum, height) => sum + height, PADDING + (heading ? HEADING_HEIGHT : 0));
  }

  // Runs before the menu is drawn, so it never appears in the wrong place first.
  function placeByTrigger(event: ToggleEvent<HTMLDivElement>) {
    const button = document.querySelector(`[popovertarget="${CSS.escape(id)}"]`);
    if (event.newState !== "open" || !button) return;
    const { top, bottom, left, right, width } = ((isFitted && button.closest("[data-menu-width]")) || button).getBoundingClientRect();
    const fitsBelow = bottom + GAP + getHeight() < window.innerHeight;
    Object.assign(event.currentTarget.style, {
      top: fitsBelow ? `${bottom + GAP}px` : "auto",
      bottom: fitsBelow ? "auto" : `${window.innerHeight - top + GAP}px`,
      left: align === "start" ? `${left}px` : "auto",
      right: align === "end" ? `${document.documentElement.clientWidth - right}px` : "auto",
      width: isFitted ? `${width}px` : "auto",
      transformOrigin: `${fitsBelow ? "top" : "bottom"} ${align === "start" ? "left" : "right"}`,
    });
  }

  function handleToggle(event: ToggleEvent<HTMLDivElement>) {
    const close = () => menu.current?.hidePopover();
    if (event.newState === "open") {
      getItems()[0]?.focus({ preventScroll: true });
      window.addEventListener("scroll", close, { once: true, passive: true });
    }
  }

  function handleKeyDown(event: KeyboardEvent) {
    const all = getItems();
    const current = all.indexOf(document.activeElement as HTMLElement);
    const targets: Record<string, number> = {
      ArrowDown: (current + 1) % all.length,
      ArrowUp: (current - 1 + all.length) % all.length,
      Home: 0,
      End: all.length - 1,
    };
    const target = targets[event.key];
    if (target !== undefined) {
      event.preventDefault();
      all[target]?.focus();
    } else if (event.key === "Tab") {
      menu.current?.hidePopover();
    } else if (event.key.length === 1 && event.key !== " " && !event.metaKey && !event.ctrlKey) {
      const afterCurrent = [...all.slice(current + 1), ...all.slice(0, current + 1)];
      const typed = event.key.toLowerCase();
      afterCurrent.find((item) => item.dataset.label?.toLowerCase().startsWith(typed))?.focus();
    }
  }

  return (
    <>
      {trigger({ popoverTarget: id, "aria-haspopup": "menu" })}
      <div
        aria-label={label}
        className={cx(
          "fixed inset-auto m-0 rounded-xl bg-card p-1 text-foreground shadow-float transition-[opacity,scale,display,overlay] transition-discrete duration-150 ease-out not-open:scale-[0.98] not-open:opacity-0 starting:open:scale-[0.98] starting:open:opacity-0",
          isFitted ? "min-w-52" : "min-w-44",
        )}
        id={id}
        onBeforeToggle={placeByTrigger}
        onKeyDown={handleKeyDown}
        onToggle={handleToggle}
        popover="auto"
        ref={menu}
        role="menu"
      >
        {heading && <div className="flex h-7 max-w-72 items-center px-2 text-xs text-muted-foreground">{heading}</div>}
        {items.map((item) => (
          <Fragment key={item.label}>
            {item.startsGroup && <div className="-mx-1 my-1 border-t" role="separator" />}
            <button
              aria-checked={item.checked}
              aria-disabled={item.disabled || undefined}
              className={cx(
                "flex w-full items-center gap-2 rounded-lg px-2 text-left text-ui focus-visible:bg-accent focus-visible:outline-none pointer-coarse:h-11",
                item.detail ? "h-11" : "h-8",
                item.disabled ? "cursor-default text-muted-foreground" : "cursor-pointer hover:bg-accent",
                item.tone === "danger" && "text-attention",
              )}
              data-label={item.label}
              onClick={() => {
                if (item.disabled) return;
                menu.current?.hidePopover();
                item.onSelect?.();
              }}
              role={item.checked === undefined ? "menuitem" : "menuitemradio"}
              tabIndex={-1}
              type="button"
            >
              {item.mark}
              {item.icon && <Icon className={cx("shrink-0", !item.tone && "text-muted-foreground")} name={item.icon} />}
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{item.label}</span>
                {item.detail && <span className="block truncate text-xs text-muted-foreground">{item.detail}</span>}
              </span>
              {item.hint && <span className="shrink-0 pl-3 text-xs text-muted-foreground">{item.hint}</span>}
              {item.checked && <Icon className="shrink-0" name="check" />}
            </button>
          </Fragment>
        ))}
      </div>
    </>
  );
}

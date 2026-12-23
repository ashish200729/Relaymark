"use client";

import { useId, useRef, type KeyboardEvent, type ReactNode, type ToggleEvent } from "react";
import { cx } from "@/lib/cx";
import { Icon, type IconName } from "./icon";

const GAP = 6;
const ITEM_HEIGHT = 36;

export interface MenuItem {
  label: string;
  icon?: IconName;
  tone?: "danger";
  onSelect: () => void;
}

interface TriggerProps {
  popoverTarget: string;
  "aria-haspopup": "menu";
}

interface MenuProps {
  label: string;
  items: MenuItem[];
  align?: "start" | "end";
  trigger: (props: TriggerProps) => ReactNode;
}

export function Menu({ label, items, align = "end", trigger }: MenuProps) {
  const id = useId();
  const menu = useRef<HTMLDivElement>(null);

  const getItems = () => [...(menu.current?.querySelectorAll<HTMLElement>("[role=menuitem]") ?? [])];

  // Runs before the menu is drawn, so it never appears in the wrong place first.
  function placeByTrigger(event: ToggleEvent<HTMLDivElement>) {
    const button = document.querySelector(`[popovertarget="${CSS.escape(id)}"]`);
    if (event.newState !== "open" || !button) return;
    const { top, bottom, left, right } = button.getBoundingClientRect();
    const fitsBelow = bottom + GAP + items.length * ITEM_HEIGHT + 16 < window.innerHeight;
    Object.assign(event.currentTarget.style, {
      top: fitsBelow ? `${bottom + GAP}px` : "auto",
      bottom: fitsBelow ? "auto" : `${window.innerHeight - top + GAP}px`,
      left: align === "start" ? `${left}px` : "auto",
      right: align === "end" ? `${document.documentElement.clientWidth - right}px` : "auto",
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
    } else if (event.key.length === 1 && event.key !== " ") {
      const afterCurrent = [...all.slice(current + 1), ...all.slice(0, current + 1)];
      const typed = event.key.toLowerCase();
      afterCurrent.find((item) => item.textContent.toLowerCase().startsWith(typed))?.focus();
    }
  }

  return (
    <>
      {trigger({ popoverTarget: id, "aria-haspopup": "menu" })}
      <div
        aria-label={label}
        className="fixed inset-auto m-0 min-w-48 rounded-xl bg-card p-1 text-foreground shadow-float transition-[opacity,scale,display,overlay] transition-discrete duration-150 ease-out not-open:scale-[0.97] not-open:opacity-0 starting:open:scale-[0.97] starting:open:opacity-0"
        id={id}
        onBeforeToggle={placeByTrigger}
        onKeyDown={handleKeyDown}
        onToggle={handleToggle}
        popover="auto"
        ref={menu}
        role="menu"
      >
        {items.map((item) => (
          <button
            className={cx(
              "flex h-9 w-full cursor-pointer items-center gap-2.5 rounded-lg px-2.5 text-left text-sm transition-transform duration-200 ease-out hover:bg-accent active:scale-[0.98] focus-visible:bg-accent focus-visible:outline-none",
              item.tone === "danger" && "text-attention",
            )}
            key={item.label}
            onClick={() => {
              menu.current?.hidePopover();
              item.onSelect();
            }}
            role="menuitem"
            tabIndex={-1}
            type="button"
          >
            {item.icon && <Icon className={cx(!item.tone && "text-muted-foreground")} name={item.icon} />}
            {item.label}
          </button>
        ))}
      </div>
    </>
  );
}

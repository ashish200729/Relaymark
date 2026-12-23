"use client";

import { useId, type KeyboardEvent, type ReactNode } from "react";
import { cx } from "@/lib/cx";
import { formatNumber } from "@/lib/format";
import { useSlidingIndicator } from "@/lib/use-sliding-indicator";

interface TabsProps<Value extends string> {
  label: string;
  // Set it to reach a tab from outside, as `${id}-${value}`.
  id?: string;
  tabs: readonly { value: Value; label: string; count?: number; mark?: ReactNode }[];
  value: Value;
  onChange: (value: Value) => void;
  // The content of the selected tab.
  children: ReactNode;
}

export function Tabs<Value extends string>({ label, id: givenId, tabs, value, onChange, children }: TabsProps<Value>) {
  const ownId = useId();
  const id = givenId ?? ownId;
  const list = useSlidingIndicator<HTMLDivElement>(value);

  function handleKeyDown(event: KeyboardEvent) {
    const current = tabs.findIndex((tab) => tab.value === value);
    const targets: Record<string, number> = {
      ArrowRight: (current + 1) % tabs.length,
      ArrowLeft: (current - 1 + tabs.length) % tabs.length,
      Home: 0,
      End: tabs.length - 1,
    };
    const index = targets[event.key];
    const target = index === undefined ? undefined : tabs[index];
    if (!target || index === undefined) return;
    event.preventDefault();
    onChange(target.value);
    list.current?.querySelectorAll<HTMLElement>("[role=tab]")[index]?.focus();
  }

  return (
    <div>
      <div
        aria-label={label}
        className="group/tabs relative flex gap-5 overflow-x-auto border-b [scrollbar-width:none]"
        onKeyDown={handleKeyDown}
        ref={list}
        role="tablist"
      >
        {tabs.map((tab) => {
          const selected = tab.value === value;
          return (
            <button
              aria-controls={`${id}-panel`}
              aria-selected={selected}
              className={cx(
                "flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-md text-sm font-medium transition-colors duration-150 focus-visible:-outline-offset-2",
                selected ? "text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
              data-selected={selected}
              id={`${id}-${tab.value}`}
              key={tab.value}
              onClick={() => onChange(tab.value)}
              role="tab"
              tabIndex={selected ? 0 : -1}
              type="button"
            >
              <span className="max-w-32 truncate">{tab.label}</span>
              {tab.mark}
              {tab.count !== undefined && (
                <span className="text-ui font-normal text-muted-foreground tabular-nums">
                  {formatNumber(tab.count)}
                </span>
              )}
            </button>
          );
        })}
        <span
          aria-hidden="true"
          className="absolute bottom-0 left-0 h-0.5 w-(--indicator-width) translate-x-(--indicator-x) rounded-full bg-foreground ease-spring group-data-ready/tabs:transition-[translate,width] group-data-ready/tabs:duration-[420ms]"
          role="presentation"
        />
      </div>
      <div aria-labelledby={`${id}-${value}`} className="pt-5" id={`${id}-panel`} role="tabpanel">
        {children}
      </div>
    </div>
  );
}

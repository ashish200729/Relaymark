"use client";

import { useEffect, useRef, type KeyboardEvent, type ReactNode } from "react";

const OPEN_DELAY_MS = 500;
const GAP = 6;
const EDGE = 8;

interface TooltipProps {
  text: string;
  // "right" suits a narrow strip of icons.
  side?: "top" | "right";
  disabled?: boolean;
  className?: string;
  children: ReactNode;
}

// Shows the name of an icon-only control. Screen readers get that name from the
// control's own label, so the bubble is hidden from them.
export function Tooltip({ text, side = "top", disabled = false, className = "inline-flex", children }: TooltipProps) {
  const anchor = useRef<HTMLSpanElement>(null);
  const bubble = useRef<HTMLSpanElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => () => clearTimeout(timer.current), []);

  function show() {
    if (disabled || !anchor.current || !bubble.current) return;
    bubble.current.showPopover();
    const target = anchor.current.getBoundingClientRect();
    const { width, height } = bubble.current.getBoundingClientRect();
    if (side === "right") {
      bubble.current.style.left = `${target.right + GAP}px`;
      bubble.current.style.top = `${target.top + (target.height - height) / 2}px`;
      return;
    }
    const centered = target.left + target.width / 2 - width / 2;
    const left = Math.min(Math.max(centered, EDGE), window.innerWidth - width - EDGE);
    const above = target.top - height - GAP;
    bubble.current.style.left = `${left}px`;
    bubble.current.style.top = `${above < EDGE ? target.bottom + GAP : above}px`;
  }

  function showAfter(delay: number) {
    clearTimeout(timer.current);
    timer.current = setTimeout(show, delay);
  }

  function hide() {
    clearTimeout(timer.current);
    if (bubble.current?.matches(":popover-open")) bubble.current.hidePopover();
  }

  return (
    <span
      className={className}
      onBlur={hide}
      // A closing menu gives focus back while it is still closing, and the browser
      // refuses to open one popover in the middle of another.
      onFocus={(event) => {
        if (event.target.matches(":focus-visible")) showAfter(0);
      }}
      onKeyDown={(event: KeyboardEvent) => event.key === "Escape" && hide()}
      onPointerDown={hide}
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse") showAfter(OPEN_DELAY_MS);
      }}
      onPointerLeave={hide}
      ref={anchor}
    >
      {children}
      <span
        aria-hidden="true"
        className="pointer-events-none fixed inset-auto m-0 max-w-60 rounded-md bg-primary px-2 py-1 text-xs text-primary-foreground transition-[opacity,translate,display,overlay] transition-discrete duration-150 ease-out not-open:translate-y-0.5 not-open:opacity-0 starting:open:translate-y-0.5 starting:open:opacity-0"
        popover="manual"
        ref={bubble}
      >
        {text}
      </span>
    </span>
  );
}

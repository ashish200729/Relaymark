"use client";

import { useEffect, useRef, type ReactNode, type RefObject } from "react";
import { cx } from "@/lib/cx";

interface ScrollAreaProps {
  className?: string;
  ref?: RefObject<HTMLDivElement | null>;
  children: ReactNode;
}

// A part of the page that scrolls by itself. The browser sends Page Down, Space
// and the arrows to whatever has focus, so this takes it when nothing else has.
export function ScrollArea({ className, ref, children }: ScrollAreaProps) {
  const own = useRef<HTMLDivElement>(null);
  const area = ref ?? own;

  useEffect(() => {
    if (document.activeElement === document.body) area.current?.focus({ preventScroll: true });
  }, [area]);

  return (
    <div className={cx("outline-none", className)} ref={area} tabIndex={-1}>
      {children}
    </div>
  );
}

"use client";

import { useRef, useSyncExternalStore, type KeyboardEvent, type PointerEvent } from "react";
import {
  CLOSED_WIDTH,
  getIsOpen,
  getWidth,
  MAX_WIDTH,
  MIN_WIDTH,
  saveSidebar,
  setIsOpen,
  setWidth,
  subscribeToSidebar,
  toggleSidebar,
} from "@/lib/sidebar";

// Dragged narrower than this, the sidebar closes.
const CLOSE_BELOW = 136;
const KEY_STEP = 16;

const readWidth = () => (getIsOpen() ? getWidth() : CLOSED_WIDTH);

// The line between the sidebar and the page. Drag it to change the width, or
// drag it shut. Double-click for the first width again.
export function SidebarEdge() {
  const width = useSyncExternalStore(subscribeToSidebar, readWidth, () => undefined);
  const widthBefore = useRef<number>(undefined);

  function handlePointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    widthBefore.current = getWidth();
    event.currentTarget.setPointerCapture(event.pointerId);
    document.documentElement.dataset.sidebarDragging = "";
  }

  function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const isOpen = event.clientX >= CLOSE_BELOW;
    if (isOpen !== getIsOpen()) setIsOpen(isOpen);
    // Dragged shut, it keeps the width it had, for when it opens again.
    setWidth(isOpen ? event.clientX : widthBefore.current);
  }

  function handleRelease() {
    delete document.documentElement.dataset.sidebarDragging;
    saveSidebar();
  }

  function handleKeyDown(event: KeyboardEvent) {
    const targets: Record<string, number> = {
      ArrowLeft: getWidth() - KEY_STEP,
      ArrowRight: getWidth() + KEY_STEP,
      Home: MIN_WIDTH,
      End: MAX_WIDTH,
    };
    const target = targets[event.key];
    if (event.key === "Enter") return toggleSidebar();
    if (target === undefined) return;
    event.preventDefault();
    setIsOpen(true);
    setWidth(target);
    saveSidebar();
  }

  return (
    <div
      aria-label="Sidebar width"
      aria-orientation="vertical"
      aria-valuemax={MAX_WIDTH}
      aria-valuemin={CLOSED_WIDTH}
      aria-valuenow={width}
      className="group/edge absolute inset-y-0 -right-1.5 w-3 cursor-col-resize touch-none focus-visible:outline-none"
      onDoubleClick={() => {
        setIsOpen(true);
        setWidth();
        saveSidebar();
      }}
      onKeyDown={handleKeyDown}
      onLostPointerCapture={handleRelease}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      role="separator"
      tabIndex={0}
    >
      <span className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-control opacity-0 transition-opacity duration-200 ease-out group-hover/edge:opacity-100 group-hover/edge:delay-75 group-focus-visible/edge:bg-foreground group-focus-visible/edge:opacity-100 group-active/edge:opacity-100" />
    </div>
  );
}

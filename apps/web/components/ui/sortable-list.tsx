"use client";

import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { cx } from "@/lib/cx";
import { Icon } from "./icon";

// Smaller movements are a click that was not quite still.
const DRAG_AFTER_PX = 5;
const SETTLE_MS = 220;

interface Drag {
  from: number;
  to: number;
  // How far the row has moved, and how far apart rows are.
  y: number;
  step: number;
  // Let go, and on its way to its new place.
  isSettling: boolean;
}

interface SortableListProps<Item> {
  label: string;
  items: Item[];
  onReorder: (items: Item[]) => void;
  onDraggingChange?: (isDragging: boolean) => void;
  children: (item: Item) => ReactNode;
}

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

function move<Item>(items: Item[], from: number, to: number): Item[] {
  const next = items.filter((_, index) => index !== from);
  next.splice(to, 0, items[from] as Item);
  return next;
}

// Rows of the same height that can be put in another order: by dragging a row
// with a mouse, its handle with a finger, or with Alt and the arrow keys.
export function SortableList<Item extends { id: string; label: string }>({
  label,
  items,
  onReorder,
  onDraggingChange,
  children,
}: SortableListProps<Item>) {
  const list = useRef<HTMLUListElement>(null);
  const press = useRef<{ index: number; y: number }>(undefined);
  const wasDragged = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const [drag, setDrag] = useState<Drag>();
  const [message, setMessage] = useState("");
  const isMoving = drag !== undefined && !drag.isSettling;

  useEffect(() => () => clearTimeout(timer.current), []);

  function finish(to: number) {
    press.current = undefined;
    if (!drag || drag.isSettling) return;
    setDrag({ ...drag, to, y: (to - drag.from) * drag.step, isSettling: true });
    timer.current = setTimeout(() => {
      setDrag(undefined);
      // The click that ends a drag has come and gone. The next one is meant.
      wasDragged.current = false;
      onDraggingChange?.(false);
      if (to !== drag.from) reorder(drag.from, to);
    }, SETTLE_MS);
  }

  function reorder(from: number, to: number) {
    onReorder(move(items, from, to));
    setMessage(`${items[from]?.label} is now ${to + 1} of ${items.length}`);
  }

  useEffect(() => {
    if (!isMoving) return;
    const cancel = (event: globalThis.KeyboardEvent) => event.key === "Escape" && finish(drag.from);
    window.addEventListener("keydown", cancel);
    return () => window.removeEventListener("keydown", cancel);
  });

  function handlePointerDown(event: PointerEvent<HTMLLIElement>, index: number) {
    wasDragged.current = false;
    const isHandle = event.target instanceof Element && event.target.closest("[data-handle]");
    // A finger on the row itself scrolls the page.
    if (event.button !== 0 || drag || items.length < 2 || (event.pointerType !== "mouse" && !isHandle)) return;
    press.current = { index, y: event.clientY };
  }

  function handlePointerMove(event: PointerEvent<HTMLLIElement>) {
    const [first, second] = list.current?.children ?? [];
    if (!press.current || !(first instanceof HTMLElement) || !(second instanceof HTMLElement)) return;
    const { index, y: start } = press.current;
    const y = event.clientY - start;
    if (!drag) {
      if (Math.abs(y) < DRAG_AFTER_PX) return;
      event.currentTarget.setPointerCapture(event.pointerId);
      wasDragged.current = true;
      onDraggingChange?.(true);
    }
    const step = second.offsetTop - first.offsetTop;
    const last = items.length - 1;
    setDrag({
      from: index,
      to: clamp(index + Math.round(y / step), 0, last),
      y: clamp(y, -index * step - 6, (last - index) * step + 6),
      step,
      isSettling: false,
    });
  }

  function handleKeyDown(event: KeyboardEvent<HTMLLIElement>, index: number) {
    const to = index + ({ ArrowUp: -1, ArrowDown: 1 }[event.key] ?? 0);
    if (!event.altKey || drag || to === index) return;
    event.preventDefault();
    if (to < 0 || to >= items.length) return;
    const focused = document.activeElement;
    reorder(index, to);
    // Moving a row in the page can take focus away from it.
    requestAnimationFrame(() => focused instanceof HTMLElement && focused.focus());
  }

  // The row being dragged follows the pointer. The ones it passes step aside.
  function getShift(index: number): number {
    if (!drag) return 0;
    if (index === drag.from) return drag.y;
    if (index > drag.from && index <= drag.to) return -drag.step;
    if (index < drag.from && index >= drag.to) return drag.step;
    return 0;
  }

  return (
    <>
      <ul aria-label={label} className="flex flex-col gap-0.5" ref={list}>
        {items.map((item, index) => {
          const isDragged = drag?.from === index;
          return (
            <li
              className={cx(
                "group/row rounded-lg select-none",
                drag && (!isDragged || drag.isSettling) && "transition-transform duration-[220ms] ease-out",
                isDragged && "z-10 cursor-grabbing bg-card shadow-float",
              )}
              key={item.id}
              onClickCapture={(event) => {
                // Letting go after a drag is not a click.
                if (!wasDragged.current) return;
                event.preventDefault();
                event.stopPropagation();
              }}
              onDragStart={(event) => event.preventDefault()}
              onKeyDown={(event) => handleKeyDown(event, index)}
              onPointerCancel={() => drag && finish(drag.from)}
              onPointerDown={(event) => handlePointerDown(event, index)}
              onPointerMove={handlePointerMove}
              onPointerUp={() => (drag ? finish(drag.to) : (press.current = undefined))}
              style={drag && { transform: `translateY(${getShift(index)}px)` }}
            >
              {children(item)}
            </li>
          );
        })}
      </ul>
      <p className="sr-only" role="status">
        {message}
      </p>
    </>
  );
}

// Always there for a finger, and on hover for a mouse.
export function DragHandle({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cx(
        "grid size-6 cursor-grab touch-none place-items-center rounded-md text-muted-foreground transition-opacity duration-150 group-hover/row:opacity-100 pointer-fine:opacity-0",
        className,
      )}
      data-handle
    >
      <Icon name="grip" size={14} />
    </span>
  );
}

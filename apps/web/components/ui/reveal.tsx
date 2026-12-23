"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

// Makes room smoothly for something that appears, changes size or goes away, so
// what is below it slides instead of jumping. Render it even when it is empty.
export function Reveal({ children }: { children: ReactNode }) {
  const content = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number>();

  useEffect(() => {
    const element = content.current;
    if (!element) return;
    const observer = new ResizeObserver(() => setHeight(element.offsetHeight));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="overflow-hidden transition-[height] duration-[340ms] ease-color" style={{ height }}>
      {/* A flow root keeps margins inside, so they are part of the height. */}
      <div className="flow-root" ref={content}>
        {children}
      </div>
    </div>
  );
}

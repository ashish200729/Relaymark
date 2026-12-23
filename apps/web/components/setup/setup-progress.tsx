"use client";

import type { SetupPage } from "@relaymark/shared";
import { useSelectedLayoutSegment } from "next/navigation";
import { cx } from "@/lib/cx";

const stops = ["Project", "Sources", "App"];

// How far along the line each page is, in percent. Connecting is still part of
// "Sources", so the dot is on its way to the next stop.
const places: Record<SetupPage, { stop: number; percent: number }> = {
  project: { stop: 0, percent: 0 },
  sources: { stop: 1, percent: 50 },
  connect: { stop: 1, percent: 75 },
  app: { stop: 2, percent: 100 },
};

// The delivery line from our logo, with one stop for each part of setup.
export function SetupProgress() {
  const page = (useSelectedLayoutSegment() ?? "project") as SetupPage;
  const { stop: current, percent } = places[page];

  return (
    // Clipped, because the dot is carried by a layer that slides past the end.
    <nav aria-label="Setup" className="-mx-2 mb-8 overflow-x-clip px-2 lg:mb-[max(2rem,6vh)]">
      <div aria-hidden="true" className="relative mx-1.5 h-3">
        <span className="absolute inset-x-0 top-1/2 -mt-px border-t-[1.5px] border-dotted border-control" />
        <span
          className="absolute inset-x-0 top-1/2 -mt-px h-[1.5px] origin-left bg-foreground transition-transform duration-700 ease-spring"
          style={{ transform: `scaleX(${percent / 100})` }}
        />
        {stops.map((stop, index) => (
          <span
            className={cx(
              "absolute top-1/2 size-2.25 -translate-1/2 rounded-full border-[1.5px] transition-colors duration-500",
              index <= current ? "border-foreground bg-foreground" : "border-control bg-background",
            )}
            key={stop}
            style={{ left: `${index * 50}%` }}
          />
        ))}
        <span className="absolute inset-0 transition-transform duration-700 ease-spring" style={{ transform: `translateX(${percent}%)` }}>
          <span className="absolute top-1/2 left-0 size-3.25 -translate-1/2 rounded-full bg-foreground ring-4 ring-background" />
        </span>
      </div>
      <ol className="mt-2.5 grid grid-cols-3 text-ui">
        {stops.map((stop, index) => (
          <li
            aria-current={index === current ? "step" : undefined}
            className={cx(
              "transition-colors duration-300 nth-2:text-center nth-3:text-right",
              index === current ? "font-medium" : "text-muted-foreground",
            )}
            key={stop}
          >
            {stop}
          </li>
        ))}
      </ol>
    </nav>
  );
}

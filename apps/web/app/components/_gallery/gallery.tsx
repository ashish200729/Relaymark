"use client";

import { Suspense, useEffect, useState } from "react";
import { Segmented } from "@/components/ui/segmented";
import { Controls } from "./controls";
import { Data } from "./data";
import { Dashboard } from "./dashboard";
import { Events } from "./events";
import { Foundations } from "./foundations";
import { Overlays } from "./overlays";
import { Playground } from "./playground";

const themes = [
  { value: "system", label: "System" },
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
] as const;

const sections = [
  ["colour", "Colour"],
  ["type", "Type"],
  ["buttons", "Buttons"],
  ["forms", "Forms"],
  ["overlays", "Pop-ups"],
  ["data", "Status and feedback"],
  ["events", "Events"],
  ["dashboard", "Dashboard"],
  ["playground", "Playground"],
];

export function Gallery() {
  const [theme, setTheme] = useState<(typeof themes)[number]["value"]>("system");

  useEffect(() => {
    if (theme === "system") delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = theme;
  }, [theme]);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 sm:px-8 lg:grid lg:grid-cols-[11rem_minmax(0,1fr)] lg:gap-12">
      <nav aria-label="Components" className="hidden lg:block">
        <ul className="sticky top-0 flex flex-col gap-0.5 pt-16">
          {sections.map(([id, title]) => (
            <li key={id}>
              <a
                className="-ml-2.5 block rounded-lg px-2.5 py-1.5 text-sm text-muted-foreground hover:bg-accent hover:text-foreground"
                href={`#${id}`}
              >
                {title}
              </a>
            </li>
          ))}
        </ul>
      </nav>
      <main className="min-w-0">
        <header className="flex flex-col gap-6 pt-12 pb-12 sm:flex-row sm:items-end sm:justify-between lg:pt-16">
          <div>
            <h1 className="text-4xl font-medium tracking-[-0.03em]">Components</h1>
            <p className="mt-2 text-muted-foreground">Made-up data. This page only exists in development.</p>
          </div>
          <div>
            <Segmented label="Theme" onChange={setTheme} options={themes} value={theme} />
          </div>
        </header>
        <Foundations />
        <Controls />
        <Overlays />
        <Data />
        <Suspense>
          <Events />
          <Dashboard />
          <Playground />
        </Suspense>
      </main>
    </div>
  );
}

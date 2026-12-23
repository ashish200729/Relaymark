import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "./logo";
import { ThemeToggle } from "./theme-toggle";

interface SplitLayoutProps {
  // Fills the panel behind the aside.
  art: ReactNode;
  // Shown on the panel, on wide screens only.
  aside?: ReactNode;
  controls?: ReactNode;
  children: ReactNode;
}

// One task on the left and a picture beside it. On a narrow screen the picture
// fades in below instead.
export function SplitLayout({ art, aside, controls, children }: SplitLayoutProps) {
  return (
    <div className="flex flex-1 flex-col lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
      <div className="flex flex-col">
        <header className="flex h-16 items-center justify-between gap-4 px-5 lg:px-8">
          <Link aria-label="Relaymark, home" className="touch-target inline-flex shrink-0 rounded-lg" href="/">
            <Logo />
          </Link>
          <div className="flex min-w-0 items-center gap-1">
            {controls}
            <ThemeToggle />
          </div>
        </header>
        {children}
      </div>
      <div className="relative isolate flex min-h-24 flex-1 items-start justify-center max-lg:mask-t-from-40% lg:sticky lg:top-3 lg:m-3 lg:ml-0 lg:h-[calc(100dvh-1.5rem)] lg:overflow-clip lg:rounded-3xl lg:p-8 lg:pt-[16vh]">
        <div aria-hidden="true" className="absolute inset-0 -z-10 overflow-clip">
          {art}
        </div>
        {aside}
      </div>
    </div>
  );
}

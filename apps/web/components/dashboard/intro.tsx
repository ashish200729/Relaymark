import type { ReactNode } from "react";

interface IntroProps {
  // The one thing to know, then the rest of the sentence in a quieter voice.
  title: string;
  rest?: string;
  children?: ReactNode;
  actions?: ReactNode;
}

export function Intro({ title, rest, children, actions }: IntroProps) {
  return (
    <div>
      <h2 className="text-[1.625rem]/8 font-medium tracking-[-0.03em] wrap-anywhere sm:text-[1.875rem]/9">
        {title} {rest && <span className="text-muted-foreground">{rest}</span>}
      </h2>
      {(children || actions) && (
        <div className="mt-2 flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between sm:gap-8">
          {children && <div className="max-w-[62ch] min-w-0 text-sm/6 text-pretty text-soft-foreground">{children}</div>}
          {actions && <div className="flex shrink-0 flex-wrap gap-2 sm:mt-1.5">{actions}</div>}
        </div>
      )}
    </div>
  );
}

// A part of a page, with room for a link at the end of its title.
export function Part({ title, end, children }: { title: string; end?: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={title} className="mt-12">
      <div className="mb-3 flex min-h-7 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <h3 className="text-sm font-medium whitespace-nowrap">{title}</h3>
        {end}
      </div>
      {children}
    </section>
  );
}

export const panel = "overflow-hidden rounded-2xl border";

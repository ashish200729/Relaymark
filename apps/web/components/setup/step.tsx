"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { Alert } from "@/components/ui/feedback";
import { Reveal } from "@/components/ui/reveal";
import { explainFailure, type RequestFailure } from "@/lib/send-request";

// Takes focus when the page appears, so a keyboard or screen reader starts at
// the top of the new step instead of where the last one was.
export function StepHeading({ title, children }: { title: string; children: ReactNode }) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);

  return (
    <>
      <h1 className="text-[2rem]/[1.1] font-medium tracking-[-0.035em] outline-none" ref={heading} tabIndex={-1}>
        {title}
      </h1>
      <p className="mt-2.5 mb-6 text-pretty text-soft-foreground">{children}</p>
    </>
  );
}

export function StepFailure({ failure }: { failure?: RequestFailure & { number: number } }) {
  const explained = failure && explainFailure(failure);
  return (
    <Reveal>
      {explained && (
        <div className="pt-5 transition-opacity delay-120 duration-300 ease-out starting:opacity-0">
          <Alert key={failure.number} title={explained.title} tone="attention">
            {explained.advice}
          </Alert>
        </div>
      )}
    </Reveal>
  );
}

export function StepFooter({ children }: { children: ReactNode }) {
  return <div className="mt-7 flex items-center justify-between gap-3">{children}</div>;
}

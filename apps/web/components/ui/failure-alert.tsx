"use client";

import { explainFailure, type RequestFailure } from "@/lib/send-request";
import { Alert } from "./feedback";
import { Reveal } from "./reveal";

// Why a form could not be saved. The number changes each time, so screen readers
// hear the same failure again when it repeats.
export function FailureAlert({ failure }: { failure?: RequestFailure & { number: number } }) {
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

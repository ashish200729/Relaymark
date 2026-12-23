"use client";

import { Button } from "@/components/ui/button";

// Shown when any page fails to load. The details are in the server's log.
export default function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col items-center justify-center px-5 py-28 text-center">
      <h1 className="text-3xl font-medium tracking-[-0.03em]">This page couldn’t load</h1>
      <p className="mt-3 text-balance text-soft-foreground">Something went wrong on our side. Try again in a moment.</p>
      <Button className="mt-7" icon="retry" onClick={retry} variant="primary">
        Try again
      </Button>
    </main>
  );
}

"use client";

import { useEffect, useState } from "react";

// What was typed, once someone pauses, so not every letter asks the server.
export function useSettled(value: string, waitMs = 200): string {
  const [settled, setSettled] = useState(value);
  useEffect(() => {
    const timer = setTimeout(() => setSettled(value), waitMs);
    return () => clearTimeout(timer);
  }, [value, waitMs]);
  return settled;
}

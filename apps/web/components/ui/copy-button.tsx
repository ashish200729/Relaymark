"use client";

import { useEffect, useState } from "react";
import { Button, type ButtonSize, type ButtonVariant } from "./button";

const SHOW_RESULT_MS = 1_600;

interface CopyButtonProps {
  text: string;
  label?: string;
  size?: ButtonSize;
  variant?: ButtonVariant;
}

export function CopyButton({ text, label = "Copy", size = "sm", variant = "ghost" }: CopyButtonProps) {
  const [result, setResult] = useState<"copied" | "failed">();

  useEffect(() => {
    if (!result) return;
    const timer = setTimeout(() => setResult(undefined), SHOW_RESULT_MS);
    return () => clearTimeout(timer);
  }, [result]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setResult("copied");
    } catch {
      setResult("failed");
    }
  }

  return (
    <>
      <Button
        doneLabel="Copied"
        icon="copy"
        onClick={copy}
        size={size}
        state={result === "copied" ? "done" : "idle"}
        variant={variant}
      >
        {result === "failed" ? "Couldn’t copy" : label}
      </Button>
      <span className="sr-only" role="status">
        {result === "copied" && "Copied"}
        {result === "failed" && "Couldn’t copy"}
      </span>
    </>
  );
}

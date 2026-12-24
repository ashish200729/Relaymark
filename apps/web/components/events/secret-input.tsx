"use client";

import type { SourceKind } from "@relaymark/shared";
import type { Ref } from "react";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Input } from "@/components/ui/field";
import { cx } from "@/lib/cx";
import { sourceGuides } from "./source-guides";

// GitHub is the one service that lets us choose the secret.
const canGenerate = (kind: SourceKind) => kind === "github";

export const getSecretHint = (kind: SourceKind, typed: string) =>
  canGenerate(kind) && typed ? "Copy it to GitHub before you save. We won’t show it again." : sourceGuides[kind].hint;

function generateSecret(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

interface SecretInputProps {
  kind: SourceKind;
  // A saved secret is never sent back to us, so the field stays empty.
  hasSaved: boolean;
  value: string;
  onChange: (value: string) => void;
  ref?: Ref<HTMLInputElement>;
}

export function SecretInput({ kind, hasSaved, value, onChange, ref }: SecretInputProps) {
  const typed = value.trim();
  const savedNote = canGenerate(kind) ? "Saved" : "Saved. Paste to replace";
  return (
    <div className="relative">
      <Input
        autoCapitalize="none"
        autoComplete="off"
        className={cx("font-mono", canGenerate(kind) && "pr-26")}
        onChange={({ target }) => onChange(target.value)}
        placeholder={hasSaved ? savedNote : undefined}
        ref={ref}
        spellCheck={false}
        value={value}
      />
      {canGenerate(kind) && (
        <div className="absolute inset-y-0 right-1.5 flex items-center sm:right-1">
          {typed ? (
            <CopyButton text={typed} variant="secondary" />
          ) : (
            <Button onClick={() => onChange(generateSecret())} size="sm">
              Generate
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

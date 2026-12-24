"use client";

import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { cx } from "@/lib/cx";
import { formatBytes, formatNumber } from "@/lib/format";

const PREVIEW_LINES = 14;
const MAX_LINES = 2_000;
// One line can be the whole payload, and would fill the page by itself.
const PREVIEW_LETTERS = 400;
const MAX_LETTERS = 20_000;

function toLines(payload: string): string[] {
  try {
    return JSON.stringify(JSON.parse(payload), null, 2).split("\n");
  } catch {
    // Not JSON: show exactly what arrived.
    return payload.split("\n");
  }
}

function Line({ text }: { text: string }) {
  const [, indent, key, rest] = /^(\s*)("(?:[^"\\]|\\.)*":)(.*)$/.exec(text) ?? [];
  if (key === undefined) return text;
  return (
    <>
      {indent}
      <span className="text-muted-foreground">{key}</span>
      {rest}
    </>
  );
}

interface PayloadViewerProps {
  payload: string;
  // How large it really is, when only the start of it is here.
  bytes?: number;
}

export function PayloadViewer({ payload, bytes }: PayloadViewerProps) {
  const [expanded, setExpanded] = useState(false);
  const lines = useMemo(() => toLines(payload), [payload]);
  const size = useMemo(() => new TextEncoder().encode(payload).length, [payload]);
  const isCut = bytes !== undefined && bytes > size;
  const visible = lines.slice(0, expanded ? MAX_LINES : PREVIEW_LINES);
  const maxLetters = expanded ? MAX_LETTERS : PREVIEW_LETTERS;
  const isLong = lines.length > PREVIEW_LINES || lines.some((line) => line.length > PREVIEW_LETTERS);
  const isShortened = expanded && (lines.length > MAX_LINES || visible.some((line) => line.length > MAX_LETTERS));

  if (payload === "") return <p className="text-sm text-muted-foreground">This event arrived with an empty body.</p>;

  return (
    <div className="overflow-hidden rounded-xl border bg-card">
      <div className="flex items-center justify-between border-b py-1 pr-1.5 pl-4 text-ui text-muted-foreground">
        <span className="tabular-nums">
          {isCut ? `The first ${formatBytes(size)} of ${formatBytes(bytes)}` : formatBytes(bytes ?? size)}
        </span>
        <CopyButton text={payload} />
      </div>
      <pre
        aria-label="Event data"
        className={cx(
          "scroll-fade overflow-auto py-3 font-mono text-xs/5 focus-visible:-outline-offset-2",
          expanded && "max-h-112",
        )}
        role="region"
        tabIndex={0}
      >
        <code>
          {visible.map((line, index) => (
            <span className="grid grid-cols-[3rem_1fr] pr-4" key={index}>
              <span aria-hidden="true" className="pr-4 text-right text-muted-foreground select-none">
                {index + 1}
              </span>
              <span className="min-w-0 wrap-anywhere whitespace-pre-wrap">
                <Line text={line.slice(0, maxLetters)} />
                {line.length > maxLetters && (
                  <span className="text-muted-foreground"> … {formatNumber(line.length - maxLetters)} more characters</span>
                )}
              </span>
            </span>
          ))}
        </code>
      </pre>
      {isLong && (
        <div className="flex items-center justify-between gap-3 border-t px-2 py-1.5 text-ui text-muted-foreground">
          <Button onClick={() => setExpanded(!expanded)} size="sm" variant="ghost">
            {expanded ? "Show less" : lines.length > PREVIEW_LINES ? `Show ${lines.length > MAX_LINES ? "the first" : "all"} ${formatNumber(Math.min(lines.length, MAX_LINES))} lines` : "Show more"}
          </Button>
          {isShortened && <span className="pr-2 text-right">Too much to show here. Copy takes {isCut ? `the first ${formatBytes(size)}` : "all of it"}.</span>}
        </div>
      )}
    </div>
  );
}

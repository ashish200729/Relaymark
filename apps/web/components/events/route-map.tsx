import type { SourceKind } from "@relaymark/shared";
import type { ReactNode } from "react";
import { cx } from "@/lib/cx";
import { getSourceName, SourceMark } from "./source-kinds";

const list = new Intl.ListFormat("en");

interface RouteMapProps {
  projectName: string;
  sources: { kind: SourceKind; name?: string | null; isConnected: boolean }[];
  // Ready once it is saved. Until then its line stays dotted.
  app?: { name: string; isReady: boolean };
}

const box = "flex h-11 max-w-full items-center justify-center rounded-xl border px-4 text-sm font-medium";
const empty = "border-dashed border-border-strong text-muted-foreground";

// Drawn twice, so it can fade from dotted (nothing has come this way yet) to solid.
function Line({ d, isSolid }: { d: string; isSolid: boolean }) {
  const shared = "stroke-control transition-opacity duration-500 ease-color";
  return (
    <>
      <path className={cx(shared, isSolid && "opacity-0")} d={d} strokeDasharray="1 5" vectorEffect="non-scaling-stroke" />
      <path className={cx(shared, !isSolid && "opacity-0")} d={d} vectorEffect="non-scaling-stroke" />
    </>
  );
}

function Lines({ children }: { children: ReactNode }) {
  return (
    <svg className="block h-12 w-full" fill="none" preserveAspectRatio="none" strokeLinecap="round" strokeWidth="1.5" viewBox="0 0 100 48">
      {children}
    </svg>
  );
}

// How events travel: from each source, through the project, to the app.
export function RouteMap({ projectName, sources, app }: RouteMapProps) {
  const from = sources.length > 0 ? list.format(sources.map(getSourceName)) : "No sources yet";
  const hasConnection = sources.some(({ isConnected }) => isConnected);

  return (
    <figure aria-label={`${from}, then ${projectName || "your project"}, then ${app?.name || "your app"}`} role="img">
      <div className="grid auto-cols-fr grid-flow-col">
        {sources.length === 0 && (
          <div className="flex flex-col items-center gap-2">
            <span className={cx("size-11 rounded-xl border", empty)} />
            <span className="text-ui text-muted-foreground">Your sources</span>
          </div>
        )}
        {sources.map(({ kind, name }) => (
          <div className="enter flex min-w-0 flex-col items-center gap-2" key={kind}>
            <SourceMark className="size-11 rounded-xl" kind={kind} />
            <span className="max-w-full truncate px-1 text-ui text-soft-foreground">{getSourceName({ kind, name })}</span>
          </div>
        ))}
      </div>
      <Lines>
        {sources.length === 0 && <Line d="M50 4V44" isSolid={false} />}
        {sources.map(({ kind, isConnected }, index) => {
          const x = ((index + 0.5) / sources.length) * 100;
          return <Line d={`M${x} 4C${x} 28 50 20 50 44`} isSolid={isConnected} key={kind} />;
        })}
      </Lines>
      <div className="flex justify-center">
        <span className={cx(box, projectName ? "border-primary bg-primary text-primary-foreground" : empty)}>
          <span className="truncate">{projectName || "Your project"}</span>
        </span>
      </div>
      <Lines>
        <Line d="M50 4V44" isSolid={hasConnection && Boolean(app?.isReady)} />
      </Lines>
      <div className="flex justify-center">
        <span className={cx(box, app?.name ? "bg-card" : empty)}>
          <span className="truncate">{app?.name || "Your app"}</span>
        </span>
      </div>
    </figure>
  );
}

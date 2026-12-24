import Link from "next/link";
import type { ReactNode } from "react";
import { Icon, type IconName } from "@/components/ui/icon";
import { cx } from "@/lib/cx";

const tones = { quiet: "text-muted-foreground", waiting: "font-medium text-waiting", attention: "font-medium text-attention" };

export interface StateWords {
  label: string;
  icon: IconName;
  tone: keyof typeof tones;
}

export function State({ label, icon, tone }: StateWords) {
  return (
    <span className={cx("inline-flex items-center gap-1.5 text-ui whitespace-nowrap", tones[tone])}>
      <Icon className="shrink-0" name={icon} size={14} />
      {label}
    </span>
  );
}

interface ConnectionRowProps {
  href: string;
  name: string;
  // Says something about the name, right after it.
  tag?: ReactNode;
  mark: ReactNode;
  detail: string;
  state: StateWords;
  isEnabled: boolean;
  actions: ReactNode;
}

// One source or one destination. The whole row opens it, apart from its buttons.
export function ConnectionRow({ href, name, tag, mark, detail, state, isEnabled, actions }: ConnectionRowProps) {
  const isNotable = state.tone !== "quiet" || !isEnabled;
  return (
    <div className="relative flex h-18 items-center gap-3.5 border-b bg-card pr-2.5 pl-4 transition-colors duration-150 group-last/row:border-b-0 hover:bg-background sm:pr-3 sm:pl-5">
      <span className={cx("transition-opacity duration-200", !isEnabled && "opacity-55")}>{mark}</span>
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 text-sm font-medium">
          <Link
            className={cx(
              "truncate transition-colors duration-200 after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:rounded-lg focus-visible:after:outline-2 focus-visible:after:-outline-offset-2 focus-visible:after:outline-foreground",
              !isEnabled && "text-muted-foreground",
            )}
            draggable={false}
            href={href}
          >
            {name}
          </Link>
          {tag}
        </p>
        <p className="flex min-w-0 text-ui text-muted-foreground">
          <span className={cx("truncate", isNotable && "max-sm:hidden")}>{detail}</span>
          {/* On a phone there is room for one of them, so the one that matters shows. */}
          {isNotable && (
            <span className="sm:hidden">
              <State {...state} />
            </span>
          )}
        </p>
      </div>
      <span className="w-36 shrink-0 max-md:w-auto max-sm:hidden">
        <State {...state} />
      </span>
      {/* Pressing a button here must not start to drag the row. */}
      <div className="relative z-1 flex shrink-0 items-center gap-1" onPointerDown={(event) => event.stopPropagation()}>
        {actions}
      </div>
    </div>
  );
}

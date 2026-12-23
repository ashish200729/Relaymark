"use client";

import { useSyncExternalStore } from "react";
import { getTheme, setTheme, subscribeToTheme } from "@/lib/theme";
import { Icon } from "./icon";
import { Tooltip } from "./tooltip";

const layer = "col-start-1 row-start-1 transition-[opacity,rotate,scale] duration-[520ms] ease-spring";

export function ThemeToggle() {
  const theme = useSyncExternalStore(subscribeToTheme, getTheme, () => "light" as const);
  const next = theme === "dark" ? "light" : "dark";
  const label = `Switch to ${next} theme`;

  // Both icons are always there and CSS picks one, so the right one shows
  // before the page's JavaScript has loaded.
  return (
    <span className="inline-flex noscript:hidden">
      <Tooltip text={label}>
        <button
          aria-label={label}
          className="button touch-target size-9 rounded-control"
          data-state="idle"
          data-variant="ghost"
          onClick={() => setTheme(next)}
          type="button"
        >
          <span className="grid">
            <span className={`${layer} dark:scale-50 dark:-rotate-90 dark:opacity-0`}>
              <Icon name="moon" size={18} />
            </span>
            <span className={`${layer} scale-50 rotate-90 opacity-0 dark:scale-100 dark:rotate-0 dark:opacity-100`}>
              <Icon name="sun" size={18} />
            </span>
          </span>
        </button>
      </Tooltip>
    </span>
  );
}

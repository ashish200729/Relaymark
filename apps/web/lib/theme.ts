export type Theme = "light" | "dark";

const STORAGE_KEY = "theme";
const systemIsDark = "(prefers-color-scheme: dark)";

// Runs in <head> before the first paint, so a saved theme never flashes the
// other one. Kept as text because it must not wait for the app's JavaScript.
export const themeScript = `(() => {
  let saved;
  try { saved = localStorage.getItem("${STORAGE_KEY}"); } catch {}
  const system = matchMedia("${systemIsDark}").matches ? "dark" : "light";
  document.documentElement.dataset.theme = saved === "light" || saved === "dark" ? saved : system;
})()`;

const listeners = new Set<() => void>();

const getSystemTheme = (): Theme => (matchMedia(systemIsDark).matches ? "dark" : "light");

// Storage can be blocked by the browser. The switch still works for this visit.
function readSaved(): Theme | undefined {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved === "light" || saved === "dark" ? saved : undefined;
  } catch {
    return undefined;
  }
}

function save(theme: Theme) {
  try {
    // Choosing what the system already uses means following the system again.
    if (theme === getSystemTheme()) localStorage.removeItem(STORAGE_KEY);
    else localStorage.setItem(STORAGE_KEY, theme);
  } catch {}
}

function apply(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  for (const listener of listeners) listener();
}

export const getTheme = (): Theme => (document.documentElement.dataset.theme === "dark" ? "dark" : "light");

export function setTheme(theme: Theme) {
  save(theme);
  const calmly = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (calmly || !document.startViewTransition) return apply(theme);
  // A second press during the fade cancels the first one, which is fine.
  document.startViewTransition(() => apply(theme)).ready.catch(() => {});
}

// The same choice as themeScript, for a page that is drawn without running it.
export const restoreTheme = () => apply(readSaved() ?? getSystemTheme());

// Follows the system setting and choices made in other tabs.
export function subscribeToTheme(listener: () => void) {
  const system = matchMedia(systemIsDark);
  const onStorage = (event: StorageEvent) => {
    if (event.key === STORAGE_KEY || event.key === null) restoreTheme();
  };
  listeners.add(listener);
  system.addEventListener("change", restoreTheme);
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(listener);
    system.removeEventListener("change", restoreTheme);
    window.removeEventListener("storage", onStorage);
  };
}

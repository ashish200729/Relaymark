// Whether the sidebar is open, and how wide it is. Both live on <html>, so CSS
// can draw them without waiting for React, and in the browser's storage.
export const MIN_WIDTH = 208;
export const MAX_WIDTH = 320;
export const CLOSED_WIDTH = 60;
const DEFAULT_WIDTH = 240;

const STORAGE_KEY = "sidebar";
const isWide = "(min-width: 64rem)";

// Runs in <head> before the first paint, like the theme, so the sidebar never
// jumps to its saved size.
export const sidebarScript = `(() => {
  try {
    const { isOpen, width } = JSON.parse(localStorage.getItem("${STORAGE_KEY}") ?? "{}");
    const page = document.documentElement;
    if (isOpen === false) page.dataset.sidebar = "closed";
    if (width >= ${MIN_WIDTH} && width <= ${MAX_WIDTH}) page.style.setProperty("--sidebar-width", width + "px");
  } catch {}
})()`;

const listeners = new Set<() => void>();
const page = () => document.documentElement;
let isDrawerOpen = false;

function update(change: () => void) {
  change();
  for (const listener of listeners) listener();
}

export function subscribeToSidebar(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export const getIsOpen = () => page().dataset.sidebar !== "closed";
export const getWidth = () => Number.parseInt(page().style.getPropertyValue("--sidebar-width")) || DEFAULT_WIDTH;

// Storage can be blocked by the browser. The sidebar still works for this visit.
export function saveSidebar() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ isOpen: getIsOpen(), width: getWidth() }));
  } catch {}
}

export function setIsOpen(isOpen: boolean) {
  update(() => {
    if (isOpen) delete page().dataset.sidebar;
    else page().dataset.sidebar = "closed";
  });
}

export function setWidth(width: number = DEFAULT_WIDTH) {
  const allowed = Math.round(Math.min(Math.max(width, MIN_WIDTH), MAX_WIDTH));
  update(() => page().style.setProperty("--sidebar-width", `${allowed}px`));
}

// On a narrow screen the sidebar is a drawer over the page, and starts closed.
export const getIsDrawerOpen = () => isDrawerOpen;
export const setIsDrawerOpen = (isOpen: boolean) => update(() => (isDrawerOpen = isOpen));

export function toggleSidebar() {
  if (!matchMedia(isWide).matches) return setIsDrawerOpen(!isDrawerOpen);
  setIsOpen(!getIsOpen());
  saveSidebar();
}

// A drawer left open would block the page once there is room for the real one.
export function closeDrawerWhenWide() {
  const wide = matchMedia(isWide);
  const close = () => setIsDrawerOpen(false);
  wide.addEventListener("change", close);
  return () => wide.removeEventListener("change", close);
}

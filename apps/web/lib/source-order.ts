export const SOURCE_ORDER_COOKIE = "source-order";
export const SECTION_ORDER_COOKIE = "section-order";

const YEAR_SECONDS = 31_536_000;

// The order someone dragged things into. It is a cookie, so the server can draw
// them in that order straight away.
function saveOrder(cookie: string, ids: string[]) {
  document.cookie = `${cookie}=${ids.join(".")}; path=/dashboard; max-age=${YEAR_SECONDS}; samesite=lax`;
}

export const saveSourceOrder = (ids: string[]) => saveOrder(SOURCE_ORDER_COOKIE, ids);
export const saveSectionOrder = (ids: string[]) => saveOrder(SECTION_ORDER_COOKIE, ids);

export const readOrder = (cookie: string | undefined) => cookie?.split(".") ?? [];

// Anything added since the order was saved takes the place it has by default. For
// a source that is the end, and for a section of the dashboard it is where it belongs.
export function sortByOrder<Item extends { id: string }>(items: Item[], order: string[]): Item[] {
  const sorted = order.flatMap((id) => items.find((item) => item.id === id) ?? []);
  for (const [index, item] of items.entries()) if (!sorted.includes(item)) sorted.splice(index, 0, item);
  return sorted;
}

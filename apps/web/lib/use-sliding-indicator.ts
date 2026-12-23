import { useLayoutEffect, useRef } from "react";

// Keeps one shared marker under the selected option, so it slides between
// options instead of jumping. Options mark themselves with data-selected, and
// the marker reads --indicator-x and --indicator-width.
export function useSlidingIndicator<Track extends HTMLElement>(value: string) {
  const track = useRef<Track>(null);

  useLayoutEffect(() => {
    const element = track.current;
    const selected = element?.querySelector<HTMLElement>("[data-selected=true]");
    if (!element || !selected) return;

    function measure() {
      element?.style.setProperty("--indicator-x", `${selected?.offsetLeft}px`);
      element?.style.setProperty("--indicator-width", `${selected?.offsetWidth}px`);
    }

    measure();
    // From the next frame on, moves animate. The first placement does not.
    const frame = requestAnimationFrame(() => element.setAttribute("data-ready", ""));
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    observer.observe(selected);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [value]);

  return track;
}

"use client";

import type { EventPage } from "@relaymark/shared";
import { useRouter } from "next/navigation";
import { useId, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { RouteMark } from "@/components/events/route-mark";
import { SourceGlyph } from "@/components/events/source-kinds";
import { useModal } from "@/components/ui/dialog";
import { Icon } from "@/components/ui/icon";
import { cx } from "@/lib/cx";
import { useLive } from "@/lib/use-live";
import { useSettled } from "@/lib/use-settled";
import { getEventHref } from "./find-events";
import { sections, settings } from "./sections";
import { useWorkspace } from "./workspace/workspace";

const MAX_EVENTS = 8;

interface Result {
  href: string;
  label: string;
  note?: string;
  mark: ReactNode;
}

interface Group {
  title: string;
  results: Result[];
}

function useResults(search: string): { groups: Group[]; isSearching: boolean } {
  const { sources, destinations } = useWorkspace();
  // Events only once there is something to look for: the newest few tell nobody anything.
  const wanted = useSettled(search.trim());
  const { data, isOld, failure } = useLive<EventPage>(wanted ? `/api/events?q=${encodeURIComponent(wanted)}` : undefined);
  const found = wanted ? data : undefined;
  const isSearching = search.trim() !== wanted || (wanted !== "" && !failure && (!data || isOld));

  const groups = useMemo(() => {
    const typed = search.trim().toLowerCase();
    const matches = ({ label, note = "" }: Result) => `${label} ${note}`.toLowerCase().includes(typed);

    const pages = [...sections, settings].map(({ href, label, icon }) => ({ href, label, mark: <Icon name={icon} /> }));
    const places = [
      ...sources.map(({ id, name, kind }) => ({
        href: `/dashboard/sources/${id}`,
        label: name,
        note: "Source",
        mark: <SourceGlyph className="size-3.5" kind={kind} />,
      })),
      ...destinations.map(({ id, name }) => ({
        href: `/dashboard/destinations/${id}`,
        label: name,
        note: "Destination",
        mark: <Icon name="app" />,
      })),
    ];

    return [
      {
        title: "Events",
        results: (found?.events ?? []).slice(0, MAX_EVENTS).map((event) => ({
          href: getEventHref(event),
          label: event.summary ?? event.type,
          note: event.summary ? event.type : event.source,
          mark: <RouteMark className="-mx-1" deliveries={event.deliveries} />,
        })),
      },
      { title: "Pages", results: pages.filter(matches) },
      { title: "Sources and destinations", results: places.filter(matches) },
    ].filter(({ results }) => results.length > 0);
  }, [search, found, sources, destinations]);
  return { groups, isSearching };
}

function SearchContent({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const id = useId();
  const list = useRef<HTMLDivElement>(null);
  const [search, setSearch] = useState("");
  const [active, setActive] = useState(0);
  const { groups, isSearching } = useResults(search);
  const all = groups.flatMap(({ results }) => results);

  function open(result: Result | undefined) {
    if (!result) return;
    onClose();
    router.push(result.href);
  }

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key === "Enter") {
      // Closing gives focus back to a button, which would take the same press.
      event.preventDefault();
      return open(all[active]);
    }
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (!step || all.length === 0) return;
    event.preventDefault();
    const next = (active + step + all.length) % all.length;
    setActive(next);
    list.current?.querySelectorAll("[role=option]")[next]?.scrollIntoView({ block: "nearest" });
  }

  return (
    <>
      <div className="flex h-13 shrink-0 items-center gap-3 border-b px-4">
        <Icon className="shrink-0 text-muted-foreground" name="search" />
        <input
          aria-activedescendant={all.length > 0 ? `${id}-${active}` : undefined}
          aria-controls={`${id}-list`}
          aria-expanded
          aria-label="Search"
          autoComplete="off"
          autoFocus
          className="h-full min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground sm:text-sm"
          onChange={({ target }) => {
            setSearch(target.value);
            setActive(0);
            list.current?.scrollTo({ top: 0, behavior: "instant" });
          }}
          onKeyDown={handleKeyDown}
          placeholder="Customer, order number or event"
          role="combobox"
          spellCheck={false}
          value={search}
        />
        <button
          className="shrink-0 cursor-pointer rounded-md border px-1.5 text-xs/5 text-muted-foreground hover:text-foreground"
          onClick={onClose}
          type="button"
        >
          Esc
        </button>
      </div>
      <div aria-label="Results" className="max-h-[min(26rem,60dvh)] overflow-y-auto overscroll-contain p-2" id={`${id}-list`} ref={list} role="listbox">
        {groups.map(({ title, results }) => (
          <div aria-label={title} className="pb-1" key={title} role="group">
            <p aria-hidden="true" className="flex h-7 items-center px-2.5 text-xs text-muted-foreground">
              {title}
            </p>
            {results.map((result) => {
              const index = all.indexOf(result);
              return (
                <div
                  aria-selected={index === active}
                  className={cx(
                    "flex h-9 cursor-pointer items-center gap-3 rounded-lg px-2.5 text-ui pointer-coarse:h-11",
                    index === active && "bg-accent",
                  )}
                  id={`${id}-${index}`}
                  key={result.href}
                  onClick={() => open(result)}
                  onPointerMove={() => index !== active && setActive(index)}
                  role="option"
                >
                  <span className="grid size-4 shrink-0 place-items-center text-muted-foreground">{result.mark}</span>
                  <span className="min-w-0 truncate font-medium">{result.label}</span>
                  {result.note && <span className="ml-auto shrink-0 pl-3 text-xs text-muted-foreground">{result.note}</span>}
                </div>
              );
            })}
          </div>
        ))}
        {all.length === 0 && (
          <p className="px-6 py-12 text-center text-sm text-muted-foreground" role="status">
            {isSearching
              ? "Searching your events…"
              : `Nothing matches “${search}”. Try an email address or an order number, such as 4490.`}
          </p>
        )}
      </div>
    </>
  );
}

// It opens at once: something used this often should not make anyone wait.
export function Search({ open, onClose }: { open: boolean; onClose: () => void }) {
  const dialog = useModal(open);
  return (
    <dialog
      aria-label="Search"
      className="fixed inset-x-0 top-[12dvh] bottom-auto m-0 mx-auto w-[calc(100%-1.5rem)] max-w-xl flex-col overflow-hidden rounded-2xl bg-card text-foreground shadow-float backdrop:bg-overlay open:flex"
      onClick={(event) => event.target === event.currentTarget && onClose()}
      onClose={onClose}
      ref={dialog}
    >
      {open && <SearchContent onClose={onClose} />}
    </dialog>
  );
}

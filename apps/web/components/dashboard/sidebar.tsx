"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useSyncExternalStore, type MouseEvent, type ReactNode } from "react";
import { useSignOut } from "@/components/auth/use-sign-out";
import { Drawer } from "@/components/ui/dialog";
import { Icon } from "@/components/ui/icon";
import { Menu } from "@/components/ui/menu";
import { DragHandle, SortableList } from "@/components/ui/sortable-list";
import { Tooltip } from "@/components/ui/tooltip";
import { cx } from "@/lib/cx";
import { formatCount } from "@/lib/format";
import {
  closeDrawerWhenWide,
  getIsDrawerOpen,
  getIsOpen,
  setIsDrawerOpen,
  subscribeToSidebar,
  toggleSidebar,
} from "@/lib/sidebar";
import { saveSectionOrder, sortByOrder } from "@/lib/source-order";
import { getTheme, setTheme, subscribeToTheme } from "@/lib/theme";
import { useShortcut } from "@/lib/use-shortcut";
import { useSlidingIndicator } from "@/lib/use-sliding-indicator";
import { ProjectMark } from "./project-mark";
import { Search } from "./search";
import { sections, settings } from "./sections";
import { SidebarEdge } from "./sidebar-edge";
import { fadesWhenClosed, iconRow, markRow, SidebarItem, sidebarRow } from "./sidebar-item";
import { useWorkspace } from "./workspace/workspace";

function ProjectMenu({ isClosed }: { isClosed: boolean }) {
  const router = useRouter();
  const { projectName, sources, destinations } = useWorkspace();

  return (
    <Menu
      align="start"
      isFitted
      items={[
        {
          label: projectName,
          mark: <ProjectMark name={projectName} />,
          detail: `${formatCount(sources.length, "source")}, ${formatCount(destinations.length, "destination")}`,
          checked: true,
          onSelect: () => router.push("/dashboard"),
        },
        { label: "Project settings", icon: "settings", startsGroup: true, onSelect: () => router.push(settings.href) },
        { label: "New project", icon: "plus", hint: "One for now", disabled: true },
      ]}
      label="Project"
      trigger={(props) => (
        <Tooltip className="flex min-w-0 flex-1" disabled={!isClosed} side="right" text={projectName}>
          <button {...props} className={cx(sidebarRow, markRow, "hover:bg-accent/60")} data-menu-width type="button">
            <ProjectMark name={projectName} />
            <span className={cx("min-w-0 flex-1 truncate text-sm", fadesWhenClosed)}>{projectName}</span>
            <Icon className={cx("mr-0.5 shrink-0 text-muted-foreground", fadesWhenClosed)} name="chevrons" />
          </button>
        </Tooltip>
      )}
    />
  );
}

function Account({ isClosed, onSignOut }: { isClosed: boolean; onSignOut: () => void }) {
  const { email } = useWorkspace();
  const theme = useSyncExternalStore(subscribeToTheme, getTheme, () => "light" as const);
  const isDark = theme === "dark";

  return (
    <Menu
      align="start"
      isFitted
      items={[
        {
          label: isDark ? "Light theme" : "Dark theme",
          icon: isDark ? "sun" : "moon",
          onSelect: () => setTheme(isDark ? "light" : "dark"),
        },
        { label: "Sign out", icon: "signOut", onSelect: onSignOut },
      ]}
      label="Account"
      trigger={(props) => (
        <Tooltip className="flex min-w-0 flex-1" disabled={!isClosed} side="right" text={email}>
          <button {...props} className={cx(sidebarRow, markRow, "hover:bg-accent/60")} data-menu-width type="button">
            <span
              aria-hidden="true"
              className="grid size-6 shrink-0 place-items-center rounded-full bg-accent text-xs uppercase ring-1 ring-border-strong ring-inset"
            >
              {email[0]}
            </span>
            <span className={cx("min-w-0 flex-1 truncate font-normal text-soft-foreground", fadesWhenClosed)}>{email}</span>
            <Icon className={cx("mr-0.5 shrink-0 text-muted-foreground", fadesWhenClosed)} name="chevrons" />
          </button>
        </Tooltip>
      )}
    />
  );
}

interface ContentProps {
  isClosed: boolean;
  order: string[];
  onReorder: (ids: string[]) => void;
  onSearch: () => void;
  onSignOut: () => void;
}

function SidebarContent({ isClosed, order, onReorder, onSearch, onSignOut }: ContentProps) {
  const pathname = usePathname();
  const { incidents } = useWorkspace();
  const shortcut = useShortcut("K");
  const [isDragging, setIsDragging] = useState(false);
  const track = useSlidingIndicator<HTMLElement>([pathname, ...order].join());
  const needsYou = incidents.filter(({ status }) => status === "needs-you").length;
  const isCurrent = (href: string) => (href === "/dashboard" ? pathname === href : pathname.startsWith(href));

  return (
    <div className="flex h-full min-w-0 flex-1 flex-col overflow-hidden px-3 pt-2.5 pb-2.5">
      <div className="flex shrink-0">
        <ProjectMenu isClosed={isClosed} />
      </div>
      <div className="mt-2 flex shrink-0">
        <Tooltip className="flex min-w-0 flex-1" disabled={!isClosed} side="right" text={`Search (${shortcut})`}>
          <button
            aria-haspopup="dialog"
            className={cx(
              sidebarRow,
              iconRow,
              "font-normal text-muted-foreground ring-1 ring-border-strong ring-inset hover:bg-accent/60 hover:text-foreground closed:ring-transparent",
            )}
            onClick={onSearch}
            type="button"
          >
            <Icon className="shrink-0" name="search" />
            <span className={cx("min-w-0 flex-1 truncate", fadesWhenClosed)}>Search</span>
            <kbd className={cx("font-sans text-xs text-muted-foreground pointer-coarse:hidden", fadesWhenClosed)}>{shortcut}</kbd>
          </button>
        </Tooltip>
      </div>
      <nav
        aria-label="Dashboard"
        className="group/nav relative -mx-1 mt-4 flex flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-contain px-1"
        ref={track}
      >
        {/* One marker that slides to the current page. It steps out of the way while a row is dragged. */}
        <span
          aria-hidden="true"
          className={cx(
            "absolute inset-x-1 top-0 h-(--indicator-height) translate-y-(--indicator-y) rounded-lg bg-accent ease-spring group-data-ready/nav:transition-[translate,opacity] group-data-ready/nav:duration-[360ms]",
            isDragging && "opacity-0",
          )}
        />
        <SortableList
          items={sortByOrder(sections, order)}
          label="Sections"
          onDraggingChange={setIsDragging}
          onReorder={(next) => onReorder(next.map(({ id }) => id))}
        >
          {({ id, href, icon, label }) => (
            <SidebarItem
              count={id === "incidents" ? needsYou : 0}
              countLabel={`${formatCount(needsYou, "incident")} to look at`}
              end={
                <DragHandle className="-mr-1.5 hidden pointer-fine:group-hover/row:grid closed:hidden!" />
              }
              href={href}
              icon={icon}
              isClosed={isClosed}
              isCurrent={isCurrent(href)}
              label={label}
            />
          )}
        </SortableList>
        <div className="mt-auto pt-4">
          <SidebarItem {...settings} isClosed={isClosed} isCurrent={isCurrent(settings.href)} />
        </div>
      </nav>
      <div className="mt-1 flex shrink-0">
        <Account isClosed={isClosed} onSignOut={onSignOut} />
      </div>
    </div>
  );
}

// The sidebar beside the page, on wide screens.
function Docked({ children }: { children: ReactNode }) {
  return (
    <aside
      className="relative z-20 hidden h-dvh w-(--sidebar-width) shrink-0 transition-[width] duration-300 ease-out lg:flex in-data-sidebar-dragging:duration-100 closed:w-15"
      data-docked
    >
      {children}
    </aside>
  );
}

export function Sidebar({ sectionOrder }: { sectionOrder: string[] }) {
  const pathname = usePathname();
  const isOpen = useSyncExternalStore(subscribeToSidebar, getIsOpen, () => true);
  const isDrawerOpen = useSyncExternalStore(subscribeToSidebar, getIsDrawerOpen, () => false);
  const [isSearching, setIsSearching] = useState(false);
  const [order, setOrder] = useState(sectionOrder);
  const signOut = useSignOut();

  useEffect(closeDrawerWhenWide, []);
  useEffect(() => setIsDrawerOpen(false), [pathname]);
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if (!(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey) return;
      const actions: Record<string, () => void> = { b: toggleSidebar, k: () => setIsSearching((was) => !was) };
      const action = actions[event.key.toLowerCase()];
      if (!action) return;
      event.preventDefault();
      if (!event.repeat) action();
    }
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  const content = {
    order,
    onSignOut: signOut,
    onReorder(ids: string[]) {
      setOrder(ids);
      saveSectionOrder(ids);
    },
    onSearch() {
      setIsDrawerOpen(false);
      setIsSearching(true);
    },
  };

  // The page someone is already on does not change the address, so a press on
  // any link closes the drawer.
  const closeAfterLink = (event: MouseEvent) =>
    event.target instanceof Element && event.target.closest("a") && setIsDrawerOpen(false);

  return (
    <>
      <Docked>
        <SidebarContent {...content} isClosed={!isOpen} />
        <SidebarEdge />
      </Docked>
      <Drawer label="Menu" onClose={() => setIsDrawerOpen(false)} open={isDrawerOpen}>
        <div className="flex min-h-0 flex-1" onClick={closeAfterLink}>
          <SidebarContent {...content} isClosed={false} />
        </div>
      </Drawer>
      <Search onClose={() => setIsSearching(false)} open={isSearching} />
    </>
  );
}

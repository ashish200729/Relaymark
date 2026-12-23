"use client";

import { IconButton } from "@/components/ui/button";
import { toggleSidebar } from "@/lib/sidebar";
import { useShortcut } from "@/lib/use-shortcut";

export function SidebarToggle() {
  const shortcut = useShortcut("B");
  return <IconButton icon="sidebar" label={`Open or close the sidebar (${shortcut})`} onClick={toggleSidebar} />;
}

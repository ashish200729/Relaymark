import type { IconName } from "@/components/ui/icon";

export interface Section {
  id: string;
  href: string;
  label: string;
  icon: IconName;
}

export const sections: Section[] = [
  { id: "overview", href: "/dashboard", label: "Overview", icon: "overview" },
  { id: "events", href: "/dashboard/events", label: "Events", icon: "list" },
  { id: "needs-you", href: "/dashboard/needs-you", label: "Needs you", icon: "alert" },
  { id: "incidents", href: "/dashboard/incidents", label: "Incidents", icon: "flag" },
  { id: "sources", href: "/dashboard/sources", label: "Sources", icon: "sources" },
  { id: "destinations", href: "/dashboard/destinations", label: "Destinations", icon: "destinations" },
  { id: "playground", href: "/dashboard/playground", label: "Playground", icon: "flask" },
];

export const settings: Section = { id: "settings", href: "/dashboard/settings", label: "Settings", icon: "settings" };

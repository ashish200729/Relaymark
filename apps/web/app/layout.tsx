import type { Metadata } from "next";
import { ToastProvider } from "@/components/ui/toast";
import { fontVariables } from "@/lib/fonts";
import { sidebarScript } from "@/lib/sidebar";
import { themeScript } from "@/lib/theme";
import "./globals.css";

export const metadata: Metadata = {
  // Links to the sharing image need the full address of the site.
  metadataBase: process.env.WEB_URL ? new URL(process.env.WEB_URL) : undefined,
  title: { default: "Relaymark", template: "%s · Relaymark" },
  description: "Relaymark saves every webhook the moment it arrives, then delivers it when your app is ready.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${fontVariables} h-full antialiased`}
      data-scroll-behavior="smooth"
      // The script below sets the theme and the sidebar before React starts.
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: `${themeScript};${sidebarScript}` }} />
      </head>
      <body className="flex min-h-full flex-col">
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}

import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Relaymark", template: "%s · Relaymark" },
  description: "Receives your webhooks, delivers them to your apps, and recovers the ones that fail.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}

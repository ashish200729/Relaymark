"use client";

import { useLayoutEffect } from "react";
import { fontVariables } from "@/lib/fonts";
import { restoreTheme } from "@/lib/theme";
import ErrorPage from "./error";
import "./globals.css";

// The last resort: the layout itself failed, so this replaces the whole page
// and has to bring its own fonts, colours and theme.
export default function GlobalError() {
  useLayoutEffect(restoreTheme, []);

  return (
    <html className={`${fontVariables} h-full antialiased`} lang="en" suppressHydrationWarning>
      <head>
        <title>Something went wrong · Relaymark</title>
      </head>
      <body className="flex min-h-full flex-col">
        {/* A full reload, because whatever broke is still in memory. */}
        <ErrorPage retry={() => window.location.reload()} />
      </body>
    </html>
  );
}

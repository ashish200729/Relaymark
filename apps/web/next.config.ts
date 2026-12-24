import { existsSync } from "node:fs";
import { MAX_EVENT_BYTES } from "@relaymark/shared";
import type { NextConfig } from "next";

// The apps share one file of settings, at the project root. Hosts set their own.
const settings = new URL("../../.env.local", import.meta.url);
if (existsSync(settings)) process.loadEnvFile(settings);

const contentSecurityPolicy = [
  // Everything a page needs comes from this site, so nothing that slips into one can
  // load a script from elsewhere, or send what it finds there.
  "default-src 'self'",
  "img-src 'self' data:",
  // Next.js writes scripts into pages that are made in advance, where a nonce for
  // each visit is not possible. In development it also needs eval.
  `script-src 'self' 'unsafe-inline'${process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "object-src 'none'",
  // Nobody can put our pages inside theirs and trick someone into clicking.
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
];

const securityHeaders = {
  "Content-Security-Policy": contentSecurityPolicy.join("; "),
  "Referrer-Policy": "strict-origin-when-cross-origin",
  // Browsers come back over https only. They ignore this on localhost.
  "Strict-Transport-Security": "max-age=63072000",
  "X-Content-Type-Options": "nosniff",
};

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // Its badge covers part of the dashboard. Errors still show without it.
  devIndicators: false,
  headers: () => [
    { source: "/:path*", headers: Object.entries(securityHeaders).map(([key, value]) => ({ key, value })) },
  ],
  cacheComponents: true,
  partialPrefetching: true,
  // Next.js quietly cuts off a body that is longer than this. A little more than
  // the API takes, so the API sees that it is too long and says so.
  experimental: { proxyClientMaxBodySize: MAX_EVENT_BYTES + 64 * 1024 },
  images: { formats: ["image/avif", "image/webp"] },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;

import { existsSync } from "node:fs";
import { MAX_EVENT_BYTES } from "@relaymark/shared";
import type { NextConfig } from "next";

// The apps share one file of settings, at the project root. Hosts set their own.
const settings = new URL("../../.env.local", import.meta.url);
if (existsSync(settings)) process.loadEnvFile(settings);

const securityHeaders = {
  // Nobody can put our pages inside theirs and trick someone into clicking.
  "Content-Security-Policy": "frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  "Referrer-Policy": "strict-origin-when-cross-origin",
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

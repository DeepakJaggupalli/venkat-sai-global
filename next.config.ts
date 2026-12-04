import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === "production";

/**
 * Venkat Sai Global — Next.js configuration.
 *
 * Rendering model: Cache Components is intentionally DISABLED. Every route is
 * rendered dynamically (the root layout reads cookies), and data is read
 * straight from PostgreSQL through the domain modules in `src/modules`.
 * Do not add `"use cache"` directives — see docs/CONVENTIONS.md.
 *
 * Content-Security-Policy (nonce based) is applied per request in src/proxy.ts.
 */
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), usb=(), browsing-topics=()",
  },
  ...(isProd
    ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }]
    : []),
];

/**
 * X-Frame-Options SAMEORIGIN (not DENY, so the admin heatmap viewer can frame public pages) on every path except the
 * job openings widget, which partner websites frame. The source mirrors FRAMEABLE_PATHS in src/proxy.ts (whose CSP
 * allows any frame ancestor there); src/modules/job-widget/frame-headers.test.ts keeps the two in step.
 */
const sameOriginFramingHeaders = [{ key: "X-Frame-Options", value: "SAMEORIGIN" }];
const NOT_FRAMEABLE_SOURCE = "/:path((?!embed/openings$).*)";

const s3PublicHost = process.env.STORAGE_PUBLIC_HOST;

const nextConfig: NextConfig = {
  // Local end-to-end runs start several dev servers side by side, each with its own build folder.
  ...(process.env.NEXT_DIST_DIR ? { distDir: process.env.NEXT_DIST_DIR } : {}),
  // Dev server only: those servers are reached at http://127.0.0.1:<port>. Next.js blocks its dev resources
  // (/_next/hmr) for origins other than localhost, and without that socket the client never hydrates.
  allowedDevOrigins: ["127.0.0.1", "localhost"],
  poweredByHeader: false,
  reactStrictMode: true,
  // Native / Node-only packages must not be bundled. sanitize-html is deliberately bundled: it is
  // CommonJS but depends on the ESM-only htmlparser2 12, which the Vercel runtime refuses to require().
  serverExternalPackages: ["@node-rs/argon2", "sharp", "pg", "nodemailer", "qrcode", "web-push"],
  experimental: {
    // Enables forbidden() / unauthorized() from next/navigation.
    authInterrupts: true,
    serverActions: {
      bodySizeLimit: "4mb",
    },
    // Local test servers (NEXT_DIST_DIR set) keep compiled pages in memory only: the on-disk dev cache grew to
    // ~9 GB during long browser-testing runs and filled the drive.
    ...(process.env.NEXT_DIST_DIR ? { turbopackFileSystemCacheForDev: false } : {}),
  },
  images: {
    qualities: [60, 75, 90],
    remotePatterns: s3PublicHost ? [{ protocol: "https", hostname: s3PublicHost }] : [],
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      { source: NOT_FRAMEABLE_SOURCE, headers: sameOriginFramingHeaders },
    ];
  },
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

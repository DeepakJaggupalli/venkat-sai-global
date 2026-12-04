import { unstable_doesMiddlewareMatch, unstable_getResponseFromNextConfig } from "next/experimental/testing/server";
import { NextRequest } from "next/server";
import { describe, expect, it } from "vitest";

import { buildContentSecurityPolicy, config, FRAMEABLE_PATHS, isFrameablePath, proxy } from "@/proxy";

import nextConfig from "../../../next.config";
import { EMBED_OPENINGS_PATH } from "./links";

/** The framing rules for the widget live in src/proxy.ts (CSP) and next.config.ts (X-Frame-Options). */

const directive = (csp: string | null, name: string) => csp?.split("; ").find((d) => d.startsWith(`${name} `)) ?? null;
const cspFor = (path: string, headers?: Record<string, string>) => proxy(new NextRequest(`http://localhost:3000${path}`, { headers })).headers.get("content-security-policy");
const configHeadersFor = async (path: string) => (await unstable_getResponseFromNextConfig({ url: `https://venkatsai.example${path}`, nextConfig })).headers;

describe("framing of the job widget", () => {
  it("makes the widget frameable by its exact path only", () => {
    expect(FRAMEABLE_PATHS).toContain(EMBED_OPENINGS_PATH);
    expect(isFrameablePath("/embed/openings")).toBe(true);
    for (const path of ["/", "/embed", "/embed/openings/x", "/embed/openings-x", "/requirements", "/admin/content/job-widget"]) {
      expect(isFrameablePath(path)).toBe(false);
    }
  });

  it("lets any site frame the widget while every other page stays same-origin", () => {
    expect(directive(buildContentSecurityPolicy({ nonce: "n", isDev: false, frameable: true }), "frame-ancestors")).toBe("frame-ancestors *");
    expect(directive(buildContentSecurityPolicy({ nonce: "n", isDev: false }), "frame-ancestors")).toBe("frame-ancestors 'self'");
    expect(directive(cspFor("/embed/openings?limit=3&theme=dark"), "frame-ancestors")).toBe("frame-ancestors *");
    for (const path of ["/", "/requirements", "/embed/openings/x", "/jobs"]) {
      expect(directive(cspFor(path), "frame-ancestors")).toBe("frame-ancestors 'self'");
    }
  });

  it("keeps the rest of the policy on the widget", () => {
    const widget = cspFor("/embed/openings");
    expect(directive(widget, "script-src")).toMatch(/'nonce-[^']+' 'strict-dynamic'/);
    expect(directive(widget, "object-src")).toBe("object-src 'none'");
    expect(directive(widget, "base-uri")).toBe("base-uri 'self'");
    expect(directive(widget, "frame-src")).toBe(directive(cspFor("/requirements"), "frame-src"));
  });

  it("never sets a cookie on the widget, even for a signed-in visitor", () => {
    const headers = { cookie: "vsg_session=token", accept: "text/html", "sec-fetch-dest": "iframe" };
    expect(proxy(new NextRequest("http://localhost:3000/embed/openings", { headers })).headers.get("set-cookie")).toBeNull();
    // Other pages still slide the session cookie.
    expect(proxy(new NextRequest("http://localhost:3000/requirements", { headers })).headers.get("set-cookie")).toContain("vsg_session=token");
  });

  it("runs the proxy on the widget", () => {
    expect(unstable_doesMiddlewareMatch({ config, url: "/embed/openings?limit=3" })).toBe(true);
  });

  it("sends X-Frame-Options on every path except the frameable ones", async () => {
    // next.config.ts spells the frameable paths out in its header source: adding one to FRAMEABLE_PATHS fails here until it does.
    for (const path of FRAMEABLE_PATHS) {
      const headers = await configHeadersFor(`${path}?limit=3`);
      expect(headers.get("x-frame-options"), path).toBeNull();
      expect(headers.get("x-content-type-options"), path).toBe("nosniff");
      expect(headers.get("referrer-policy"), path).toBe("strict-origin-when-cross-origin");
      expect(headers.get("permissions-policy"), path).toContain("camera=()");
    }
    for (const path of ["/", "/requirements", "/admin/content/job-widget", "/embed", "/embed/openings/more", "/embed/openingsx", "/api/v1/health"]) {
      const headers = await configHeadersFor(path);
      expect(headers.get("x-frame-options"), path).toBe("SAMEORIGIN");
      expect(headers.get("x-content-type-options"), path).toBe("nosniff");
    }
  });
});

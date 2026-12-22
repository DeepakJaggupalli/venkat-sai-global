/**
 * Landing pages of QR campaigns (pure, no database): which page a short link may open and the URL with its UTM tags.
 * A landing path is a relative path of this website with an optional query: never another site (no protocol, no
 * "//"), never a signed-in portal (PROTECTED_PREFIXES of proxy.ts), never an API, an internal Next.js path or another
 * short link (a loop).
 */
import { QR_CAMPAIGN_LANDING_MAX, type QrCampaignChannel } from "@/db/schema/qr-campaigns";
import { isProtectedPath } from "@/proxy";

/** Path segments: letters, digits and - . _ ~ % ; query: the same plus = & + , */
const LANDING_RE = /^\/[A-Za-z0-9\-._~%/]*(?:\?[A-Za-z0-9\-._~%=&+,]*)?$/;
const BLOCKED_PREFIXES = ["/api", "/_next", "/q", "/dev"] as const;

function underPrefix(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}/`);
}

/** The cleaned landing path, or null when it is not a safe page of this website. */
export function safeLandingPath(input: string | null | undefined): string | null {
  if (typeof input !== "string") return null;
  const value = input.trim();
  if (!value || value.length > QR_CAMPAIGN_LANDING_MAX) return null;
  if (value.startsWith("//") || !LANDING_RE.test(value)) return null;
  const path = value.split("?")[0]!;
  if (path.split("/").some((segment) => segment === "." || segment === "..")) return null;
  if (isProtectedPath(path) || BLOCKED_PREFIXES.some((prefix) => underPrefix(path, prefix))) return null;
  return value;
}

/** The landing path with utm_source=qr_campaign, utm_medium=<channel> and utm_campaign=<code> added. */
export function campaignLandingUrl(landingPath: string, code: string, channel: QrCampaignChannel): string {
  const [path, query = ""] = landingPath.split("?", 2) as [string, string?];
  const params = new URLSearchParams(query);
  params.set("utm_source", "qr_campaign");
  params.set("utm_medium", channel);
  params.set("utm_campaign", code);
  return `${path}?${params.toString()}`;
}

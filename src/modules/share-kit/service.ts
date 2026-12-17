import "server-only";

import { and, count, eq, isNotNull, isNull, sql, type SQL } from "drizzle-orm";

import { SETTINGS } from "@/config/settings";
import { db } from "@/db";
import { cmsEntries, countries, cvSubmissions, files, mediaAssets, shareKitVisits } from "@/db/schema";
import { ActionError } from "@/lib/actions";
import { absoluteUrl } from "@/lib/env";
import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";
import { audit } from "@/modules/audit";
import { fileUrl } from "@/modules/files";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { POSTER_COLLECTION } from "@/modules/recruitment-posters/service";
import { getSetting, getSettings, setSetting } from "@/modules/settings";
import { featureOn } from "@/modules/settings/feature-gate";
import { loadSocialSourceDetails } from "@/modules/social/sources";

import { readViaCookie, VIA_COOKIE } from "./cookie";
import type { SaveShareSitesInput } from "./schemas";
import { BUILT_IN_SHARE_SITES, mergeShareSites, renderShareText, shareSiteOpenUrl, shareSitesToSetting, SHARE_SITE_KEY_RE, type ShareImageSize, type ShareSite } from "./sites";

/**
 * Share kit for job sites without an API: the site list (built-in + share_kit.sites), the ready text and link per
 * site for one published requirement poster, the /go/ visit count and the visits and CVs per site.
 *
 * Privacy: counts are numbers only. A visit adds one to (poster, site, India day); the visitor's IP hash is used only
 * for the one-hour repeat limit in the rate-limit store and is never written next to the count. No candidate data.
 */

const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** One counted visit per visitor, poster and site per hour. */
const VISIT_REPEAT_SECONDS = 60 * 60;
/** Link previews (WhatsApp, LinkedIn, Facebook, Telegram) fetch the link without a person behind them. */
const PREVIEW_AGENT_RE = /bot|crawler|spider|preview|facebookexternalhit|whatsapp\/|headless/i;

export const SHARE_KIT_LANDING_FALLBACK = "/requirements";

export function shareKitPagePath(entryId: string): string {
  return `/admin/requirements/posters/${entryId}/share-kit`;
}

export function shareKitGoPath(siteKey: string, slug: string): string {
  return `/go/${siteKey}/${slug}`;
}

/** Where /go/ sends the visitor, and the plain link when tracking links are off. */
export function shareKitLandingPath(siteKey: string, slug: string): string {
  return `/requirements/${slug}?utm_source=${siteKey}&utm_medium=share_kit`;
}

/** India date (YYYY-MM-DD) of `now`. */
function indiaDay(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

function assertStaff(ctx: StaffContext, permission: "content.view" | "settings.view" | "settings.manage"): void {
  if (!staffCan(ctx, permission)) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
}

// ---------------------------------------------------------------------------
// Sites
// ---------------------------------------------------------------------------

/** Every site (on and off), in order. */
export async function listShareSites(): Promise<ShareSite[]> {
  return mergeShareSites(await getSetting("share_kit.sites"));
}

/** Save the site list (settings.manage). Built-in sites can be switched off but never removed. */
export async function saveShareSites(ctx: StaffContext, input: SaveShareSitesInput): Promise<{ changed: boolean }> {
  assertStaff(ctx, "settings.manage");
  const keys = new Set(input.sites.map((s) => s.key));
  const missing = BUILT_IN_SHARE_SITES.filter((b) => !keys.has(b.key));
  if (missing.length) throw new ActionError(`Built-in sites can only be switched off, not removed (${missing.map((m) => m.name).join(", ")}). Reload the page and try again.`);

  const next = shareSitesToSetting(input.sites);
  const before = await getSetting("share_kit.sites");
  if (JSON.stringify(before ?? {}) === JSON.stringify(next)) return { changed: false };
  await setSetting("share_kit.sites", next, ctx.user.id);
  await audit({
    action: "share_kit.sites_saved",
    entityType: "platform_setting",
    entityId: "share_kit.sites",
    metadata: {
      sites: input.sites.length,
      on: input.sites.filter((s) => s.enabled).map((s) => s.key),
      custom: input.sites.filter((s) => !BUILT_IN_SHARE_SITES.some((b) => b.key === s.key)).map((s) => s.key),
    },
  });
  return { changed: true };
}

// ---------------------------------------------------------------------------
// Posters
// ---------------------------------------------------------------------------

export type ShareKitPoster = {
  id: string;
  slug: string;
  title: string;
  countryName: string | null;
  /** "Welder (SAR 1,500)" lines: salaries exactly as written on the poster, never converted or added. */
  trades: string[];
  /** Source picture for the downloads; null = the poster has no picture. */
  imageFileId: string | null;
  /** Same-origin preview of the poster picture. */
  imageUrl: string | null;
  publicPath: string;
};

/** A live requirement poster: published, not deleted, with a published version (as the public pages read it). */
async function findLivePoster(where: SQL): Promise<{ id: string; slug: string; title: string; countryCode: string | null; posterAssetId: string | null; trades: unknown } | null> {
  const [row] = await db
    .select({
      id: cmsEntries.id,
      slug: cmsEntries.slug,
      title: cmsEntries.title,
      countryCode: sql<string | null>`${cmsEntries.data}->>'countryCode'`,
      posterAssetId: sql<string | null>`${cmsEntries.data}->>'posterAssetId'`,
      trades: sql<unknown>`${cmsEntries.data}->'trades'`,
    })
    .from(cmsEntries)
    .where(and(where, eq(cmsEntries.collection, POSTER_COLLECTION), eq(cmsEntries.status, "published"), isNull(cmsEntries.deletedAt), isNotNull(cmsEntries.publishedVersion)))
    .limit(1);
  return row ?? null;
}

function tradeNames(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((t: unknown) => {
    const trade = t && typeof t === "object" ? (t as { trade?: unknown }).trade : null;
    return typeof trade === "string" && trade.trim() ? [trade.trim()] : [];
  });
}

/**
 * A published requirement poster for the share kit (content.view), or null when it is not one. Its public facts come
 * from the Post everywhere item details; while those are not available the poster's own fields are used (trade names
 * without salaries).
 */
export async function getShareKitPoster(ctx: StaffContext, entryId: string): Promise<ShareKitPoster | null> {
  assertStaff(ctx, "content.view");
  if (!UUID_RE.test(entryId)) return null;
  const row = await findLivePoster(eq(cmsEntries.id, entryId));
  if (!row) return null;

  const assetId = row.posterAssetId && UUID_RE.test(row.posterAssetId) ? row.posterAssetId : null;
  const countryCode = row.countryCode && /^[A-Z]{2}$/.test(row.countryCode) ? row.countryCode : null;
  const [asset, country] = await Promise.all([
    assetId
      ? db
          .select({ file: files })
          .from(mediaAssets)
          .innerJoin(files, eq(files.id, mediaAssets.fileId))
          .where(eq(mediaAssets.id, assetId))
          .limit(1)
          .then((r) => r[0]?.file ?? null)
      : Promise.resolve(null),
    countryCode
      ? db
          .select({ name: countries.name })
          .from(countries)
          .where(eq(countries.code, countryCode))
          .limit(1)
          .then((r) => r[0]?.name ?? countryCode)
      : Promise.resolve(null),
  ]);
  const file = asset && !asset.deletedAt ? asset : null;
  const poster: ShareKitPoster = {
    id: row.id,
    slug: row.slug,
    title: row.title,
    countryName: country,
    trades: tradeNames(row.trades),
    imageFileId: file?.id ?? null,
    imageUrl: file ? fileUrl(file) : null,
    publicPath: `/requirements/${row.slug}`,
  };

  try {
    const details = await loadSocialSourceDetails({ type: "requirement_post", id: row.id });
    // The poster is already checked as live above; without item details its own fields are used.
    if (!details) return poster;
    return {
      ...poster,
      title: details.title || poster.title,
      countryName: details.countryName ?? poster.countryName,
      trades: details.trades.length ? details.trades.map((t) => (t.salary ? `${t.trade} (${t.salary})` : t.trade)) : poster.trades,
      imageFileId: details.imageFileId ?? poster.imageFileId,
    };
  } catch (error) {
    // The item details are optional here: the poster's own fields are enough for the share kit.
    logger.warn("Share kit: poster details not available, using the poster fields", { error });
    return poster;
  }
}

// ---------------------------------------------------------------------------
// The kit for one poster
// ---------------------------------------------------------------------------

export type ShareKitSiteCard = {
  key: string;
  name: string;
  text: string;
  /** The link inside the text: /go/ tracking link, or the plain page with UTM tags when tracking links are off. */
  link: string;
  /** "Open site": the posting page ({text} filled in for WhatsApp). */
  openUrl: string;
  image: ShareImageSize;
  /** null when tracking links are off (nothing is counted). */
  counts: { visits: number; cvs: number } | null;
};

export type ShareKitView = {
  poster: ShareKitPoster;
  sites: ShareKitSiteCard[];
  /** null when tracking links are off. */
  totals: { visits: number; cvs: number } | null;
};

/** Visits (all days) and CVs per site for one poster. Numbers only. */
async function shareKitCounts(entryId: string): Promise<Map<string, { visits: number; cvs: number }>> {
  const [visits, cvs] = await Promise.all([
    db
      .select({ site: shareKitVisits.siteKey, value: sql<number>`coalesce(sum(${shareKitVisits.visits}), 0)::int` })
      .from(shareKitVisits)
      .where(eq(shareKitVisits.entryId, entryId))
      .groupBy(shareKitVisits.siteKey),
    db
      .select({ site: cvSubmissions.shareSite, value: count() })
      .from(cvSubmissions)
      .where(and(eq(cvSubmissions.requirementEntryId, entryId), isNotNull(cvSubmissions.shareSite)))
      .groupBy(cvSubmissions.shareSite),
  ]);
  const out = new Map<string, { visits: number; cvs: number }>();
  for (const v of visits) out.set(v.site, { visits: Number(v.value) || 0, cvs: 0 });
  for (const c of cvs) {
    if (!c.site) continue;
    out.set(c.site, { visits: out.get(c.site)?.visits ?? 0, cvs: c.value });
  }
  return out;
}

/** The share kit of a published requirement poster (content.view): one card per site that is on, in order. */
export async function buildShareKit(ctx: StaffContext, entryId: string): Promise<ShareKitView | null> {
  const poster = await getShareKitPoster(ctx, entryId);
  if (!poster) return null;
  const [settings, linksOn] = await Promise.all([getSettings(["share_kit.sites", "social.no_fee_line", "social.registration_line"]), featureOn("social.share_kit_links")]);
  const counts = linksOn ? await shareKitCounts(poster.id) : null;
  // The no-fee line is never left out: a blank setting falls back to the default sentence.
  const noFeeLine = settings["social.no_fee_line"]?.trim() || SETTINGS["social.no_fee_line"].default;

  const sites = mergeShareSites(settings["share_kit.sites"])
    .filter((s) => s.enabled)
    .map((site): ShareKitSiteCard => {
      const link = absoluteUrl(linksOn ? shareKitGoPath(site.key, poster.slug) : shareKitLandingPath(site.key, poster.slug));
      const text = renderShareText(site.text, {
        title: poster.title,
        country: poster.countryName ?? "",
        trades: poster.trades.join(", "),
        link,
        noFeeLine,
        registrationLine: settings["social.registration_line"] ?? "",
      });
      return { key: site.key, name: site.name, text, link, openUrl: shareSiteOpenUrl(site.postUrl, text), image: site.image, counts: counts ? (counts.get(site.key) ?? { visits: 0, cvs: 0 }) : null };
    });
  const totals = counts ? sites.reduce((sum, s) => ({ visits: sum.visits + (s.counts?.visits ?? 0), cvs: sum.cvs + (s.counts?.cvs ?? 0) }), { visits: 0, cvs: 0 }) : null;
  return { poster, sites, totals };
}

// ---------------------------------------------------------------------------
// /go/<site>/<slug>
// ---------------------------------------------------------------------------

/** A tracking link that may be followed: the site is a valid key that is on and the poster is live. */
export async function resolveShareKitLink(rawSite: string, rawSlug: string): Promise<{ entryId: string; siteKey: string; slug: string } | null> {
  if (!SHARE_SITE_KEY_RE.test(rawSite) || !SLUG_RE.test(rawSlug) || rawSlug.length > 200) return null;
  const sites = await listShareSites();
  if (!sites.some((s) => s.key === rawSite && s.enabled)) return null;
  const poster = await findLivePoster(eq(cmsEntries.slug, rawSlug));
  return poster ? { entryId: poster.id, siteKey: rawSite, slug: poster.slug } : null;
}

/**
 * Add one to today's visits for the poster and site, at most once per visitor, poster and site per hour (the IP hash
 * only keys the rate limit). Link previews are not counted.
 */
export async function recordShareKitVisit(link: { entryId: string; siteKey: string }, visitor: { ipHash: string | null; userAgent: string | null }, now: Date = new Date()): Promise<boolean> {
  if (visitor.userAgent && PREVIEW_AGENT_RE.test(visitor.userAgent)) return false;
  if (visitor.ipHash) {
    const limit = await rateLimit(`share_kit:${link.entryId}:${link.siteKey}:${visitor.ipHash}`, 1, VISIT_REPEAT_SECONDS);
    if (!limit.allowed) return false;
  }
  await db
    .insert(shareKitVisits)
    .values({ entryId: link.entryId, siteKey: link.siteKey, day: indiaDay(now), visits: 1 })
    .onConflictDoUpdate({ target: [shareKitVisits.entryId, shareKitVisits.siteKey, shareKitVisits.day], set: { visits: sql`${shareKitVisits.visits} + 1`, updatedAt: now } });
  return true;
}

/** Days the vsg_via cookie lasts (share_kit.link_days, 1..30). */
export async function shareKitLinkDays(): Promise<number> {
  const days = await getSetting("share_kit.link_days");
  return typeof days === "number" && Number.isFinite(days) ? Math.min(30, Math.max(1, Math.trunc(days))) : SETTINGS["share_kit.link_days"].default;
}

/** The share kit site for a CV sent from /send-cv: the vsg_via cookie while tracking links are on, otherwise null. */
export async function shareSiteForCv(cookies: { get(name: string): { value: string } | undefined }): Promise<string | null> {
  const site = readViaCookie(cookies.get(VIA_COOKIE)?.value);
  if (!site) return null;
  return (await featureOn("social.share_kit_links")) ? site : null;
}

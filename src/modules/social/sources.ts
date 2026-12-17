import "server-only";

import { and, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";

import { db, type DbOrTx } from "@/db";
import { announcements, batches, cmsEntries, countries, courses, files, mediaAssets, workerStories, type CmsCollection } from "@/db/schema";
import { absoluteUrl, env } from "@/lib/env";
import { formatDate, formatDateTime } from "@/lib/format";
import { getCollection, publicPathFor, type EventData, type RequirementPostData } from "@/modules/content/collections";
import { linkAllowed } from "@/modules/settings/feature-gate";
import { storyPagePaths } from "@/modules/worker-stories/placement";
import { isPubliclyVisible, STORIES_PATH } from "@/modules/worker-stories/rules";

import type { SocialContentType, SocialSource, SocialSourceDetails, SocialTradeLine } from "./types";

/**
 * Public facts of a published item for posts and the share kit (x4). Every read is a light select on the item's own
 * table; the only imports from other modules are pure registries (CMS collections, story placement), so the content,
 * training and worker-stories services can call the publish hooks without an import cycle. Only public facts: never a
 * candidate's name, contact, words or photo; a worker story gives its trade, country and link only. Salaries are
 * copied as written with their currency and never added up or converted.
 */

/** The CMS collection behind each CMS content type. */
export const SOCIAL_CMS_COLLECTIONS = {
  requirement_post: "requirement_posts",
  news: "news",
  blog_post: "blog_posts",
  event: "events",
} as const satisfies Partial<Record<SocialContentType, CmsCollection>>;

export type SocialCmsType = keyof typeof SOCIAL_CMS_COLLECTIONS;

/** requirement_posts → requirement_post (null for collections that are never posted). */
export function socialTypeForCollection(collection: CmsCollection): SocialCmsType | null {
  return (Object.keys(SOCIAL_CMS_COLLECTIONS) as SocialCmsType[]).find((type) => SOCIAL_CMS_COLLECTIONS[type] === collection) ?? null;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** "900 + food allowance 350" + "AED" → "900 + food allowance 350 AED" (the currency is never assumed). */
function payText(salary: string | null | undefined, currency: string | null | undefined): string | null {
  const s = salary?.trim();
  const c = currency?.trim().toUpperCase();
  if (!s) return null;
  if (!c || s.toUpperCase().includes(c)) return s;
  return `${s} ${c}`;
}

/** "A welder" / "An electrician". */
function withArticle(word: string): string {
  return `${/^[aeiou]/i.test(word) ? "An" : "A"} ${word}`;
}

async function countryName(code: string | null | undefined, tx: DbOrTx): Promise<string | null> {
  if (!code) return null;
  const [row] = await tx.select({ name: countries.name }).from(countries).where(eq(countries.code, code)).limit(1);
  return row?.name ?? null;
}

const publicFileCondition = () => and(eq(files.visibility, "public"), isNull(files.deletedAt), sql`${files.scanStatus} <> 'infected'`);

/** The file of a public, active image of the media library (the same rules as the public pages), or null. */
async function publicImageFileOfAsset(assetId: unknown, tx: DbOrTx): Promise<string | null> {
  if (typeof assetId !== "string" || !UUID_RE.test(assetId)) return null;
  const [row] = await tx
    .select({ fileId: files.id })
    .from(mediaAssets)
    .innerJoin(files, eq(files.id, mediaAssets.fileId))
    .where(and(eq(mediaAssets.id, assetId), eq(mediaAssets.kind, "image"), eq(mediaAssets.visibility, "public"), eq(mediaAssets.status, "active"), isNull(mediaAssets.deletedAt), publicFileCondition()))
    .limit(1);
  return row?.fileId ?? null;
}

/** A public file (course cover), or null. */
async function publicFile(fileId: string | null, tx: DbOrTx): Promise<string | null> {
  if (!fileId) return null;
  const [row] = await tx
    .select({ id: files.id })
    .from(files)
    .where(and(eq(files.id, fileId), publicFileCondition()))
    .limit(1);
  return row?.id ?? null;
}

/** The event start in its own time zone (the site time zone when none or an invalid one is set). */
function eventDateText(data: Partial<EventData>): string | null {
  if (!data.startsAt) return null;
  const siteZone = env().DEFAULT_TIMEZONE;
  try {
    return formatDateTime(data.startsAt, { timeZone: data.timezone?.trim() || siteZone });
  } catch {
    return formatDateTime(data.startsAt, { timeZone: siteZone });
  }
}

async function loadCmsDetails(source: SocialSource, type: SocialCmsType, tx: DbOrTx): Promise<SocialSourceDetails | null> {
  const collection = SOCIAL_CMS_COLLECTIONS[type];
  const [entry] = await tx
    .select({ slug: cmsEntries.slug, title: cmsEntries.title, summary: cmsEntries.summary, data: cmsEntries.data, heroAssetId: cmsEntries.heroAssetId })
    .from(cmsEntries)
    .where(and(eq(cmsEntries.id, source.id), eq(cmsEntries.collection, collection), eq(cmsEntries.status, "published"), isNull(cmsEntries.deletedAt)))
    .limit(1);
  const path = entry ? publicPathFor(collection, entry.slug) : null;
  if (!entry || !path) return null;
  const base = { source, label: `${getCollection(collection).singularLabel}: ${entry.title}`, title: entry.title, url: absoluteUrl(path) };

  if (type === "requirement_post") {
    const data = entry.data as Partial<RequirementPostData>;
    const trades: SocialTradeLine[] = (data.trades ?? []).filter((t) => t.trade?.trim()).map((t) => ({ trade: t.trade.trim(), salary: payText(t.salary, t.currency) }));
    // The CV form with this requirement picked (the same link as requirementApplyHref on the public cards).
    const applyPath = `/send-cv?requirement=${encodeURIComponent(entry.slug)}`;
    return {
      ...base,
      applyUrl: (await linkAllowed(applyPath)) ? absoluteUrl(applyPath) : null,
      summary: entry.summary?.trim() || data.description?.trim() || null,
      countryName: await countryName(data.countryCode, tx),
      trades,
      dateText: null,
      imageFileId: await publicImageFileOfAsset(data.posterAssetId, tx),
    };
  }

  const event = type === "event" ? (entry.data as Partial<EventData>) : null;
  return {
    ...base,
    applyUrl: null,
    summary: entry.summary?.trim() || null,
    countryName: event ? await countryName(event.venue?.countryCode, tx) : null,
    trades: [],
    dateText: event ? eventDateText(event) : null,
    imageFileId: await publicImageFileOfAsset(entry.heroAssetId, tx),
  };
}

/** Public notices only: staff announcements (never partner requests) for the public website or everyone. */
async function loadNoticeDetails(source: SocialSource, tx: DbOrTx): Promise<SocialSourceDetails | null> {
  const [row] = await tx
    .select({ title: announcements.title, body: announcements.body, linkUrl: announcements.linkUrl })
    .from(announcements)
    .where(and(eq(announcements.id, source.id), eq(announcements.status, "published"), isNull(announcements.organizationId), sql`${announcements.audience} && array['public', 'all']::text[]`))
    .limit(1);
  if (!row) return null;
  const link = row.linkUrl?.trim() ?? "";
  const url = link.startsWith("/") && !link.startsWith("//") ? absoluteUrl(link) : /^https:\/\//i.test(link) ? link : absoluteUrl("/");
  return { source, label: `Notice: ${row.title}`, title: row.title, url, applyUrl: null, summary: row.body?.trim() || null, countryName: null, trades: [], dateText: null, imageFileId: null };
}

/** Approved, consented, published and on a public page. Trade, country and link only. */
async function loadStoryDetails(source: SocialSource, tx: DbOrTx): Promise<SocialSourceDetails | null> {
  const [row] = await tx
    .select({
      status: workerStories.status,
      consentToPublish: workerStories.consentToPublish,
      trade: workerStories.trade,
      countryCode: workerStories.countryCode,
      onStoriesPage: workerStories.onStoriesPage,
      onTradePage: workerStories.onTradePage,
      tradeSlug: workerStories.tradeSlug,
      onCountryPage: workerStories.onCountryPage,
    })
    .from(workerStories)
    .where(and(eq(workerStories.id, source.id), eq(workerStories.status, "approved"), isNull(workerStories.withdrawnAt), isNotNull(workerStories.publishedAt)))
    .limit(1);
  if (!row || !isPubliclyVisible(row)) return null;
  const country = await countryName(row.countryCode, tx);
  const trade = row.trade.trim();
  const title = `${withArticle(trade)}${country ? ` in ${country}` : ""} shared their story`;
  // The page the story's card is on: /stories, else the trade or country page that shows it.
  const path = row.onStoriesPage ? STORIES_PATH : (storyPagePaths(row).slice(2)[0] ?? STORIES_PATH);
  return { source, label: `Worker story: ${title}`, title, url: absoluteUrl(path), applyUrl: null, summary: null, countryName: country, trades: [{ trade, salary: null }], dateText: null, imageFileId: null };
}

/** A batch taking applications (open or full) of a published course. */
async function loadBatchDetails(source: SocialSource, tx: DbOrTx): Promise<SocialSourceDetails | null> {
  const [row] = await tx
    .select({
      title: batches.title,
      startsOn: batches.startsOn,
      trade: batches.trade,
      countryCode: batches.countryCode,
      courseSlug: courses.slug,
      courseTitle: courses.title,
      courseSummary: courses.summary,
      coverFileId: courses.coverFileId,
    })
    .from(batches)
    .innerJoin(courses, eq(courses.id, batches.courseId))
    .where(and(eq(batches.id, source.id), inArray(batches.status, ["open", "full"]), eq(courses.status, "published"), isNull(courses.deletedAt)))
    .limit(1);
  if (!row) return null;
  const title = row.title.trim() === row.courseTitle.trim() ? row.title : `${row.courseTitle}: ${row.title}`;
  return {
    source,
    label: `Training batch: ${title}`,
    title,
    url: absoluteUrl(`/training/${row.courseSlug}`),
    applyUrl: null,
    summary: row.courseSummary?.trim() || null,
    countryName: await countryName(row.countryCode, tx),
    trades: row.trade?.trim() ? [{ trade: row.trade.trim(), salary: null }] : [],
    dateText: row.startsOn ? formatDate(`${row.startsOn}T00:00:00Z`, { timeZone: "UTC" }) : null,
    imageFileId: await publicFile(row.coverFileId, tx),
  };
}

/**
 * Public facts of a published item for posts and the share kit. null = gone, not live, not public (partner or
 * portal-only notice), or not postable (withdrawn story). Jobs are Google-only (their URL travels on the queued row),
 * so they have no details here.
 */
export async function loadSocialSourceDetails(source: SocialSource, tx?: DbOrTx): Promise<SocialSourceDetails | null> {
  if (!UUID_RE.test(source.id)) return null;
  const t = tx ?? db;
  switch (source.type) {
    case "requirement_post":
    case "news":
    case "blog_post":
    case "event":
      return loadCmsDetails(source, source.type, t);
    case "notice":
      return loadNoticeDetails(source, t);
    case "worker_story":
      return loadStoryDetails(source, t);
    case "training_batch":
      return loadBatchDetails(source, t);
    case "job":
      return null;
  }
}

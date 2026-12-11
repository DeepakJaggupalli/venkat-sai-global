import "server-only";

import { and, count, desc, eq, inArray, isNotNull, isNull, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { cache } from "react";

import { db, type DbOrTx } from "@/db";
import { countries, cvSubmissions, files, users, workerStories } from "@/db/schema";
import { paginated, type PageQuery, type Paginated } from "@/lib/http";
import { getFile, type FileRow } from "@/modules/files";
import { countryPath, tradePath } from "@/modules/seo-landing/registry";
import { featureOn } from "@/modules/settings/feature-gate";

import { countryPageFor, isTradePageSlug } from "./placement";
import { STORIES_PAGE_SIZE, STORIES_SECTION_LIMIT } from "./rules";
import type { PublicStory, StoryViewTarget, StoryWeekSummary } from "./types";

/**
 * Worker stories: public reads and counts. A story is public only while the switch is on, the worker allowed it,
 * staff approved it and placed it on that page. Public reads return what the worker chose to show (the name made
 * from their CV name in their chosen style, trade, country, their words, the dates and whether the office edited
 * spelling or agreed a wording): never the CV, the phone, the full name or a staff note.
 */

const PUBLIC: SQL = and(eq(workerStories.status, "approved"), eq(workerStories.consentToPublish, true), isNotNull(workerStories.displayName), isNotNull(workerStories.story))!;

const PLACED: SQL = or(eq(workerStories.onStoriesPage, true), eq(workerStories.onTradePage, true), eq(workerStories.onCountryPage, true))!;

export type PublicStoryFilters = { trade?: string; country?: string };

/** The stories on /stories, optionally for one trade page or country (the page's filters). */
function onStoriesPage(filters: PublicStoryFilters = {}): SQL {
  const conditions: SQL[] = [PUBLIC, eq(workerStories.onStoriesPage, true)];
  if (filters.trade) conditions.push(eq(workerStories.tradeSlug, filters.trade));
  if (filters.country) conditions.push(eq(workerStories.countryCode, filters.country.toUpperCase()));
  return and(...conditions)!;
}

/** The stories staff placed on a trade page (/trade-jobs/<slug>). */
const onTradePage = (slug: string): SQL => and(PUBLIC, eq(workerStories.onTradePage, true), eq(workerStories.tradeSlug, slug))!;

/** The stories staff placed on a country page (/jobs-abroad/<country>). */
const onCountryPage = (countryCode: string): SQL => and(PUBLIC, eq(workerStories.onCountryPage, true), eq(workerStories.countryCode, countryCode.toUpperCase()))!;

/** Scan states a file may be shown to the public in (the same rule as /media): never while the malware scan is pending, failed or found something. */
const SERVABLE_SCAN = ["clean", "not_scanned"] as const;

/** The story's photo may be shown: "show my photo" ticked and the file there, not deleted and through the scan (files left-joined). */
const PHOTO_SERVABLE: SQL = and(
  eq(workerStories.showPhoto, true),
  isNotNull(files.id),
  isNull(files.deletedAt),
  eq(files.purpose, "worker_story_photo"),
  inArray(files.scanStatus, [...SERVABLE_SCAN]),
)!;

const COLUMNS = {
  id: workerStories.id,
  displayName: workerStories.displayName,
  trade: workerStories.trade,
  countryCode: workerStories.countryCode,
  countryName: countries.name,
  story: workerStories.story,
  helped: workerStories.helped,
  advice: workerStories.advice,
  locale: workerStories.locale,
  hasPhoto: sql<boolean>`coalesce(${PHOTO_SERVABLE}, false)`,
  publishedAt: workerStories.publishedAt,
  createdAt: workerStories.createdAt,
  editKind: workerStories.editKind,
};

/** Pinned first, then newest on the website. */
const ORDER = [desc(workerStories.pinned), desc(sql`coalesce(${workerStories.publishedAt}, ${workerStories.createdAt})`), desc(workerStories.id)];

async function selectPublic(where: SQL, limit: number, offset: number) {
  return db
    .select(COLUMNS)
    .from(workerStories)
    .leftJoin(countries, eq(countries.code, workerStories.countryCode))
    .leftJoin(files, eq(files.id, workerStories.photoFileId))
    .where(where)
    .orderBy(...ORDER)
    .limit(limit)
    .offset(offset);
}

function toPublic(r: Awaited<ReturnType<typeof selectPublic>>[number]): PublicStory {
  return {
    id: r.id,
    displayName: r.displayName ?? "",
    trade: r.trade,
    countryCode: r.countryCode ?? null,
    countryName: r.countryName ?? null,
    story: r.story ?? "",
    helped: r.helped ?? null,
    advice: r.advice ?? null,
    locale: r.locale,
    hasPhoto: r.hasPhoto === true,
    publishedAt: r.publishedAt ?? r.createdAt,
    editKind: r.editKind ?? null,
  };
}

async function publicRows(where: SQL, limit: number, offset = 0): Promise<PublicStory[]> {
  return (await selectPublic(where, limit, offset)).map(toPublic);
}

/** /stories: stories placed on the page, pinned first then newest, optionally for one trade page or country. */
export const listPublicStories = cache(async (page: PageQuery, filters: PublicStoryFilters = {}): Promise<Paginated<PublicStory>> => {
  if (!(await featureOn("site.worker_stories"))) return paginated([], 0, page);
  const where = onStoriesPage(filters);
  const [items, totals] = await Promise.all([publicRows(where, page.pageSize, page.offset), db.select({ value: count() }).from(workerStories).where(where)]);
  return paginated(items, totals[0]?.value ?? 0, page);
});

/** The default page of /stories (12 per page). */
export function storiesPage(page: number): PageQuery {
  const p = Math.min(500, Math.max(1, Math.trunc(page) || 1));
  return { page: p, pageSize: STORIES_PAGE_SIZE, offset: (p - 1) * STORIES_PAGE_SIZE };
}

/** A trade page (/trade-jobs/<slug>): the stories staff placed there (at most `limit`). */
export const storiesForTradePage = cache(async (slug: string, limit: number = STORIES_SECTION_LIMIT): Promise<PublicStory[]> => {
  if (!(await featureOn("site.worker_stories"))) return [];
  return publicRows(onTradePage(slug), limit);
});

/** A country page (/jobs-abroad/<country>): the stories staff placed there (at most `limit`). */
export const storiesForCountryPage = cache(async (countryCode: string, limit: number = STORIES_SECTION_LIMIT): Promise<PublicStory[]> => {
  if (!(await featureOn("site.worker_stories"))) return [];
  return publicRows(onCountryPage(countryCode), limit);
});

/**
 * How many stories are on /stories, optionally for one trade page or country (0 while switched off): the link band,
 * the page's noindex, the staff "See them on the website" link and the sections' "more stories" link use it.
 */
export const countPublicStories = cache(async (filters: PublicStoryFilters = {}): Promise<number> => {
  if (!(await featureOn("site.worker_stories"))) return 0;
  const [row] = await db.select({ value: count() }).from(workerStories).where(onStoriesPage(filters));
  return row?.value ?? 0;
});

/**
 * The photo of a story for /stories/photo/<id>: only while the switch is on, the story is public on some page with
 * "show my photo" ticked and the file passed the malware scan (or scanning is off). Checked on every request, so a
 * withdrawal, "photo off" or a later quarantine takes effect at once.
 */
export async function publicStoryPhoto(storyId: string): Promise<FileRow | null> {
  if (!(await featureOn("site.worker_stories"))) return null;
  const [row] = await db
    .select({ fileId: workerStories.photoFileId })
    .from(workerStories)
    .innerJoin(files, eq(files.id, workerStories.photoFileId))
    .where(and(eq(workerStories.id, storyId), PUBLIC, PLACED, PHOTO_SERVABLE))
    .limit(1);
  if (!row?.fileId) return null;
  const file = await getFile(row.fileId);
  return file && !file.deletedAt && file.purpose === "worker_story_photo" && (SERVABLE_SCAN as readonly string[]).includes(file.scanStatus) ? file : null;
}

const target = alias(workerStories, "story_target");

/** How many stories in `where` come before this one in the public order (ORDER: pinned first, then newest, then id). */
async function storiesAhead(storyId: string, where: SQL): Promise<number> {
  const [row] = await db
    .select({ value: count() })
    .from(workerStories)
    .where(
      and(
        where,
        sql`(${workerStories.pinned}, coalesce(${workerStories.publishedAt}, ${workerStories.createdAt}), ${workerStories.id}) > (select ${target.pinned}, coalesce(${target.publishedAt}, ${target.createdAt}), ${target.id} from ${workerStories} ${target} where ${target.id} = ${storyId})`,
      ),
    );
  return row?.value ?? 0;
}

type ViewRow = { id: string; onStoriesPage: boolean; onTradePage: boolean; tradeSlug: string | null; onCountryPage: boolean; countryCode: string | null };

/**
 * Where the worker can see their public story: the page of /stories its card is on, else the trade page or the
 * country page when the card is among the few those pages show. Null when no page shows it.
 */
export async function storyViewTarget(story: ViewRow): Promise<StoryViewTarget | null> {
  if (story.onStoriesPage) return { kind: "stories", page: Math.floor((await storiesAhead(story.id, onStoriesPage())) / STORIES_PAGE_SIZE) + 1 };
  if (story.onTradePage && isTradePageSlug(story.tradeSlug) && (await storiesAhead(story.id, onTradePage(story.tradeSlug))) < STORIES_SECTION_LIMIT) {
    return { kind: "page", path: tradePath(story.tradeSlug) };
  }
  const country = story.onCountryPage ? countryPageFor(story.countryCode) : null;
  if (country && story.countryCode && (await storiesAhead(story.id, onCountryPage(story.countryCode))) < STORIES_SECTION_LIMIT) {
    return { kind: "page", path: countryPath(country.slug) };
  }
  return null;
}

/**
 * Owner weekly report: counts only (no names, no text). Received, published and withdrawn between `from` (inclusive)
 * and `to` (exclusive); waiting for staff and waiting for the worker right now.
 */
export async function storyWeekSummary(from: Date, to: Date): Promise<StoryWeekSummary> {
  const inRange = (column: typeof workerStories.createdAt | typeof workerStories.publishedAt | typeof workerStories.withdrawnAt) => sql<number>`count(*) filter (where ${column} >= ${from} and ${column} < ${to})`.mapWith(Number);
  const [row] = await db
    .select({
      received: inRange(workerStories.createdAt),
      published: inRange(workerStories.publishedAt),
      withdrawn: inRange(workerStories.withdrawnAt),
      waitingForStaff: sql<number>`count(*) filter (where ${workerStories.status} = 'pending')`.mapWith(Number),
      waitingForWorker: sql<number>`count(*) filter (where ${workerStories.status} = 'awaiting_worker')`.mapWith(Number),
    })
    .from(workerStories);
  return {
    received: row?.received ?? 0,
    published: row?.published ?? 0,
    withdrawn: row?.withdrawn ?? 0,
    waitingForStaff: row?.waitingForStaff ?? 0,
    waitingForWorker: row?.waitingForWorker ?? 0,
  };
}

/**
 * The stories an account answers for (data export and account erasure): the ones it wrote, and every story of a CV
 * that carries the account's VERIFIED phone number, such as one sent from a check-in link before the account existed
 * (the People Portal shows those as the worker's own). Reads the phone with the caller's executor: account erasure
 * runs it inside its transaction, before it clears the phone.
 */
export async function accountStoriesWhere(userId: string, executor: DbOrTx = db): Promise<SQL> {
  const [user] = await executor.select({ phone: users.phone, phoneVerifiedAt: users.phoneVerifiedAt }).from(users).where(eq(users.id, userId)).limit(1);
  const written = eq(workerStories.authorUserId, userId);
  if (!user?.phone || !user.phoneVerifiedAt) return written;
  return or(written, inArray(workerStories.cvSubmissionId, executor.select({ id: cvSubmissions.id }).from(cvSubmissions).where(eq(cvSubmissions.phone, user.phone))))!;
}

/**
 * The account's own stories for a personal-data export (src/modules/privacy/export.ts): the worker's words and
 * choices, the dates and the wording the office suggested. Never the private staff note.
 */
export async function storiesForExport(userId: string): Promise<Record<string, unknown>[]> {
  const rows = await db
    .select({
      status: workerStories.status,
      source: workerStories.source,
      locale: workerStories.locale,
      nameStyle: workerStories.nameStyle,
      displayName: workerStories.displayName,
      trade: workerStories.trade,
      countryCode: workerStories.countryCode,
      story: workerStories.story,
      helped: workerStories.helped,
      advice: workerStories.advice,
      originalText: workerStories.originalText,
      proposedText: workerStories.proposedText,
      showPhoto: workerStories.showPhoto,
      consentToPublish: workerStories.consentToPublish,
      consentVersion: workerStories.consentVersion,
      consentedAt: workerStories.consentedAt,
      editKind: workerStories.editKind,
      editedAt: workerStories.editedAt,
      publishedAt: workerStories.publishedAt,
      withdrawnAt: workerStories.withdrawnAt,
      createdAt: workerStories.createdAt,
    })
    .from(workerStories)
    .where(await accountStoriesWhere(userId))
    .orderBy(desc(workerStories.createdAt));
  const iso = (v: Date | null) => (v ? v.toISOString() : null);
  return rows.map((r) => ({ ...r, consentedAt: iso(r.consentedAt), editedAt: iso(r.editedAt), publishedAt: iso(r.publishedAt), withdrawnAt: iso(r.withdrawnAt), createdAt: iso(r.createdAt) }));
}

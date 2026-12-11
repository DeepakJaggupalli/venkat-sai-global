/**
 * Worker stories with consent (site.worker_stories). Layer 46 — after cv_submissions (17), core (users, files) and
 * taxonomy (countries); imports nothing from a later layer.
 *
 * A placed worker (a CV at "departed") shares their own story from the People Portal (/talent/story; the CV is found
 * ONLY by the account's verified phone) or from their private check-in link (/checkin/<code>/story), in English, Hindi
 * or Telugu: the story, what helped, advice to others, trade, country and an optional photo. The worker chooses how the
 * name shows (first name or initials) and whether the photo shows, and must allow publication; they can change those
 * two choices or withdraw at any time (text, name and photo are erased at once, the row stays as a short tombstone).
 * Staff with candidates.manage approve, reject, fix typing mistakes only (never digits, never meaning: rules.ts), or
 * suggest a wording change that goes live only after the worker agrees, and choose where an approved story shows
 * (/stories, one trade page, the country page). Never seeded, never written by staff. ipHash only (never the raw IP).
 * Photos are private files (purpose worker_story_photo) served only through /stories/photo/<story id>, which checks
 * the story on every request, so a withdrawn photo disappears at once (never public /media URLs: cached for a year).
 * The daily task deletes rejected stories and withdrawn tombstones after stories.closed_keep_days.
 */
import { sql } from "drizzle-orm";
import { boolean, check, index, jsonb, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import type { Locale } from "@/i18n/config";

import { countryCode, pk, timestamps, tstz } from "./_shared";
import { files, users } from "./core";
import { cvSubmissions } from "./cv-submissions";
import { countries } from "./taxonomy";

/**
 * pending → approved | rejected | awaiting_worker (staff suggested a wording change, only before publication);
 * awaiting_worker → approved (worker agreed) | pending (worker kept their words, or no answer in stories.confirm_days);
 * rejected → approved (undo); any → withdrawn (only by the worker, or account erasure).
 */
export const WORKER_STORY_STATUSES = ["pending", "awaiting_worker", "approved", "rejected", "withdrawn"] as const;
export type WorkerStoryStatus = (typeof WORKER_STORY_STATUSES)[number];

/** Where the worker wrote it. */
export const WORKER_STORY_SOURCES = ["talent_portal", "checkin_link"] as const;
export type WorkerStorySource = (typeof WORKER_STORY_SOURCES)[number];

/** How the name shows on the website: "Ravi" or "R. K.". */
export const WORKER_STORY_NAME_STYLES = ["first_name", "initials"] as const;
export type WorkerStoryNameStyle = (typeof WORKER_STORY_NAME_STYLES)[number];

/** The language the worker wrote in (the People Portal languages). */
export const WORKER_STORY_LOCALES = ["en", "hi", "te"] as const satisfies readonly Locale[];
export type WorkerStoryLocale = (typeof WORKER_STORY_LOCALES)[number];

/** Staff changes to the text: "typo" (spelling only, applied directly) or "confirmed" (wording the worker agreed to). */
export const WORKER_STORY_EDIT_KINDS = ["typo", "confirmed"] as const;
export type WorkerStoryEditKind = (typeof WORKER_STORY_EDIT_KINDS)[number];

/** What happened to a suggested wording change that did not go live. */
export const WORKER_STORY_PROPOSAL_OUTCOMES = ["declined", "expired"] as const;
export type WorkerStoryProposalOutcome = (typeof WORKER_STORY_PROPOSAL_OUTCOMES)[number];

/** The three text parts of a story (plain text). */
export type WorkerStoryText = { story: string; helped: string | null; advice: string | null };

export const workerStories = pgTable(
  "worker_stories",
  {
    id: pk(),
    /** The worker's CV (status "departed" when the story was sent). A deleted CV deletes its stories. */
    cvSubmissionId: uuid()
      .notNull()
      .references(() => cvSubmissions.id, { onDelete: "cascade" }),
    /** The People Portal account that wrote it (null for check-in links). */
    authorUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    source: text({ enum: WORKER_STORY_SOURCES }).notNull(),
    locale: text({ enum: WORKER_STORY_LOCALES }).notNull().default("en"),
    status: text({ enum: WORKER_STORY_STATUSES }).notNull().default("pending"),
    nameStyle: text({ enum: WORKER_STORY_NAME_STYLES }).notNull(),
    /** Made from the CV name with nameStyle ("Ravi" / "R. K."); never typed by staff. Null once withdrawn. */
    displayName: text(),
    /** Trade as the worker gave it (prefilled from the CV). */
    trade: text().notNull(),
    countryCode: countryCode().references(() => countries.code),
    /** The worker's own words (plain text). Null once withdrawn. */
    story: text(),
    helped: text(),
    advice: text(),
    /** Private file (purpose worker_story_photo). Soft-deleted and cleared on withdrawal. */
    photoFileId: uuid().references(() => files.id, { onDelete: "set null" }),
    /** "Show my photo on the website" (the worker can switch it off and on). */
    showPhoto: boolean().notNull().default(false),
    /** "You may show my story on your website" (required to send; false only once withdrawn). */
    consentToPublish: boolean().notNull().default(false),
    /** STORY_CONSENT_VERSION of the consent text shown (src/modules/worker-stories/rules.ts). */
    consentVersion: text().notNull(),
    consentedAt: tstz().notNull(),
    /** Last staff change to the text and its kind (shown on the website: "spelling corrected by our office" / "wording agreed with ..."). */
    editKind: text({ enum: WORKER_STORY_EDIT_KINDS }),
    editedAt: tstz(),
    /** The worker's words as first sent, kept from the first staff change on (erased on withdrawal). */
    originalText: jsonb().$type<WorkerStoryText>(),
    /** A wording change waiting for the worker (status awaiting_worker only). */
    proposedText: jsonb().$type<WorkerStoryText>(),
    proposedAt: tstz(),
    proposedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    proposalOutcome: text({ enum: WORKER_STORY_PROPOSAL_OUTCOMES }),
    proposalClosedAt: tstz(),
    /** Where an approved story shows. Set by staff (may be set while waiting for the worker; only approved stories show). */
    onStoriesPage: boolean().notNull().default(false),
    onTradePage: boolean().notNull().default(false),
    /** Slug of the trade page (src/modules/seo-landing/registry.ts TRADES), checked by the service. */
    tradeSlug: text(),
    /** The country page of countryCode (registry COUNTRIES), checked by the service. */
    onCountryPage: boolean().notNull().default(false),
    /** First on /stories. */
    pinned: boolean().notNull().default(false),
    reviewedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    reviewedAt: tstz(),
    /** First time it went on the website (kept on later changes). */
    publishedAt: tstz(),
    /** Private staff note (e.g. why it was rejected). Never shown to the worker or the public. */
    staffNote: text(),
    withdrawnAt: tstz(),
    ipHash: text(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("worker_stories_active_cv_uq").on(t.cvSubmissionId).where(sql`${t.status} in ('pending', 'awaiting_worker', 'approved')`),
    index("worker_stories_cv_idx").on(t.cvSubmissionId, t.createdAt),
    index("worker_stories_status_idx").on(t.status, t.createdAt),
    index("worker_stories_public_idx").on(t.publishedAt).where(sql`${t.status} = 'approved'`),
    index("worker_stories_trade_page_idx").on(t.tradeSlug).where(sql`${t.onTradePage} = true`),
    index("worker_stories_country_idx").on(t.countryCode),
    index("worker_stories_author_idx").on(t.authorUserId),
    index("worker_stories_photo_idx").on(t.photoFileId),
    index("worker_stories_reviewed_by_idx").on(t.reviewedByUserId),
    index("worker_stories_proposed_by_idx").on(t.proposedByUserId),
    check(
      "worker_stories_text_chk",
      sql`${t.status} = 'withdrawn' or (${t.story} is not null and btrim(${t.story}) <> '' and char_length(${t.story}) <= 1500 and ${t.displayName} is not null and btrim(${t.displayName}) <> '' and char_length(${t.displayName}) <= 40)`,
    ),
    check("worker_stories_extra_len_chk", sql`coalesce(char_length(${t.helped}), 0) <= 500 and coalesce(char_length(${t.advice}), 0) <= 500 and coalesce(char_length(${t.staffNote}), 0) <= 500`),
    check("worker_stories_trade_chk", sql`btrim(${t.trade}) <> '' and char_length(${t.trade}) <= 120`),
    check("worker_stories_consent_chk", sql`${t.status} = 'withdrawn' or ${t.consentToPublish} = true`),
    check("worker_stories_proposal_chk", sql`(${t.status} = 'awaiting_worker') = (${t.proposedText} is not null)`),
    // Withdrawal erases the worker's words, name and photo and every placement at once.
    check(
      "worker_stories_withdrawn_chk",
      sql`${t.status} <> 'withdrawn' or (${t.withdrawnAt} is not null and ${t.story} is null and ${t.helped} is null and ${t.advice} is null and ${t.displayName} is null and ${t.photoFileId} is null and ${t.originalText} is null and not ${t.onStoriesPage} and not ${t.onTradePage} and not ${t.onCountryPage})`,
    ),
    check("worker_stories_photo_chk", sql`not ${t.showPhoto} or ${t.photoFileId} is not null`),
    check("worker_stories_trade_page_chk", sql`not ${t.onTradePage} or ${t.tradeSlug} is not null`),
    check("worker_stories_country_page_chk", sql`not ${t.onCountryPage} or ${t.countryCode} is not null`),
  ],
);

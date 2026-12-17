import "server-only";

import { and, count, desc, eq, inArray, isNotNull, not, or, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";

import { db, type DbOrTx } from "@/db";
import { countries, cvSubmissions, files, users, workerCheckins, workerStories } from "@/db/schema";
import type { WorkerStoryStatus, WorkerStoryText } from "@/db/schema/worker-stories";
import { isLocale, type Locale } from "@/i18n/config";
import { ActionError } from "@/lib/actions";
import { absoluteUrl } from "@/lib/env";
import { paginated, type PageQuery, type Paginated } from "@/lib/http";
import { audit, logDataAccess } from "@/modules/audit";
import { fileUrl, softDeleteFile } from "@/modules/files";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { notify } from "@/modules/notifications";
import { whatsappChatHref } from "@/modules/operations/cv-matching";
import { onSocialSourcePublished } from "@/modules/social/publish-hooks";
import { mentionsContactDetails } from "@/modules/worker-reviews/schemas";
import { whatsappOptedOut } from "@/modules/whatsapp-batches/opt-outs";

import { storyWhatsappMessage } from "./i18n";
import { countryPageFor, guessTradeSlug, isTradePageSlug, storyPagePaths } from "./placement";
import {
  checkinStoryPath,
  displayNameFor,
  isPubliclyVisible,
  isTypoOnlyEdit,
  mentionsMoney,
  nextStoryStatus,
  proposalAddsNumbers,
  sameText,
  STORY_PARTS,
  TALENT_STORY_PATH,
  type StoryTab,
} from "./rules";
import type { StoryDecisionInput, StoryPlacementInput, StoryProposeInput, StoryTypoInput } from "./schemas";
import type { StaffStoryDetail, StaffStoryListItem, StoryCounts } from "./types";
import { notifyPublished } from "./worker";

/**
 * Worker stories, the staff side (/admin/reviews/stories). Every function needs candidates.manage (approving means
 * vouching that a real placed worker wrote it); the CV name and code need candidates.view; the worker's phone (the
 * WhatsApp buttons) needs candidates.view_contact and is logged. Staff never write a story: they approve or reject it,
 * fix typing mistakes only (the server refuses other words, numbers and negations; see isTypoOnlyText for what it
 * cannot catch), or suggest a wording that goes live only after the worker agrees. Rows are locked while deciding, so two people cannot both win. Every write
 * is audited and returns the public pages to revalidate.
 */

export const TYPO_REFUSED = "This changes more than spelling. Use Suggest a change so the worker can agree to it.";
const STALE = "This story was changed in the meantime. Refresh the page to see where it is now.";

type StoryRow = typeof workerStories.$inferSelect;
export type StoryWrite = { paths: string[] };

function assertCanManage(ctx: StaffContext): void {
  if (!staffCan(ctx, "candidates.manage")) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
}

const PLACED: SQL = or(eq(workerStories.onStoriesPage, true), eq(workerStories.onTradePage, true), eq(workerStories.onCountryPage, true))!;

const TAB_WHERE: Record<StoryTab, SQL> = {
  pending: eq(workerStories.status, "pending"),
  waiting: eq(workerStories.status, "awaiting_worker"),
  live: and(eq(workerStories.status, "approved"), PLACED)!,
  approved_hidden: and(eq(workerStories.status, "approved"), not(PLACED))!,
  closed: inArray(workerStories.status, ["rejected", "withdrawn"]),
};

const TAB_ORDER: Record<StoryTab, SQL[]> = {
  pending: [desc(workerStories.createdAt)],
  waiting: [desc(sql`coalesce(${workerStories.proposedAt}, ${workerStories.createdAt})`)],
  live: [desc(workerStories.pinned), desc(sql`coalesce(${workerStories.publishedAt}, ${workerStories.createdAt})`)],
  approved_hidden: [desc(sql`coalesce(${workerStories.reviewedAt}, ${workerStories.createdAt})`)],
  closed: [desc(sql`coalesce(${workerStories.withdrawnAt}, ${workerStories.reviewedAt}, ${workerStories.createdAt})`)],
};

/** Counts per tab of /admin/reviews/stories. */
export async function storyCounts(ctx: StaffContext): Promise<StoryCounts> {
  assertCanManage(ctx);
  const tally = (where: SQL) => sql<number>`count(*) filter (where ${where})`.mapWith(Number);
  const [row] = await db
    .select({ pending: tally(TAB_WHERE.pending), waiting: tally(TAB_WHERE.waiting), live: tally(TAB_WHERE.live), approved_hidden: tally(TAB_WHERE.approved_hidden), closed: tally(TAB_WHERE.closed) })
    .from(workerStories);
  return { pending: row?.pending ?? 0, waiting: row?.waiting ?? 0, live: row?.live ?? 0, approved_hidden: row?.approved_hidden ?? 0, closed: row?.closed ?? 0 };
}

function textOf(row: Pick<StoryRow, "story" | "helped" | "advice">): WorkerStoryText | null {
  return row.story ? { story: row.story, helped: row.helped, advice: row.advice } : null;
}

const allText = (t: WorkerStoryText | null) => (t ? STORY_PARTS.map((p) => t[p] ?? "").join("\n") : "");

function toListItem(row: StoryRow, countryName: string | null): StaffStoryListItem {
  const text = textOf(row);
  return {
    id: row.id,
    status: row.status,
    live: isPubliclyVisible(row),
    displayName: row.displayName,
    trade: row.trade,
    countryCode: row.countryCode ?? null,
    countryName,
    locale: row.locale,
    source: row.source,
    excerpt: row.story ? (row.story.length > 220 ? `${row.story.slice(0, 220).trimEnd()}…` : row.story) : null,
    hasPhoto: Boolean(row.photoFileId),
    mentionsContactDetails: mentionsContactDetails(allText(text)),
    mentionsMoney: mentionsMoney(allText(text)),
    createdAt: row.createdAt,
    reviewedAt: row.reviewedAt,
    publishedAt: row.publishedAt,
    withdrawnAt: row.withdrawnAt,
  };
}

/** One tab of stories, newest first (pinned first on "On the website"). */
export async function listStoriesForStaff(ctx: StaffContext, tab: StoryTab, page: PageQuery): Promise<Paginated<StaffStoryListItem>> {
  assertCanManage(ctx);
  const where = TAB_WHERE[tab];
  const [rows, totals] = await Promise.all([
    db
      .select({ s: workerStories, countryName: countries.name })
      .from(workerStories)
      .leftJoin(countries, eq(countries.code, workerStories.countryCode))
      .where(where)
      .orderBy(...TAB_ORDER[tab], desc(workerStories.id))
      .limit(page.pageSize)
      .offset(page.offset),
    db.select({ value: count() }).from(workerStories).where(where),
  ]);
  return paginated(
    rows.map((r) => toListItem(r.s, r.countryName ?? null)),
    totals[0]?.value ?? 0,
    page,
  );
}

const proposer = alias(users, "story_proposer");
const reviewer = alias(users, "story_reviewer");

/** One story with everything staff need to decide (null when unknown). */
export async function getStoryForStaff(ctx: StaffContext, id: string): Promise<StaffStoryDetail | null> {
  assertCanManage(ctx);
  const [r] = await db
    .select({
      s: workerStories,
      countryName: countries.name,
      proposedByName: proposer.displayName,
      reviewedByName: reviewer.displayName,
      cvCode: cvSubmissions.code,
      cvName: cvSubmissions.name,
      file: { id: files.id, visibility: files.visibility, originalName: files.originalName, mimeType: files.mimeType, deletedAt: files.deletedAt },
    })
    .from(workerStories)
    .leftJoin(countries, eq(countries.code, workerStories.countryCode))
    .leftJoin(proposer, eq(proposer.id, workerStories.proposedByUserId))
    .leftJoin(reviewer, eq(reviewer.id, workerStories.reviewedByUserId))
    .leftJoin(cvSubmissions, eq(cvSubmissions.id, workerStories.cvSubmissionId))
    .leftJoin(files, eq(files.id, workerStories.photoFileId))
    .where(eq(workerStories.id, id))
    .limit(1);
  if (!r) return null;
  const s = r.s;
  const photo = r.file?.id && !r.file.deletedAt ? r.file : null;
  return {
    ...toListItem(s, r.countryName ?? null),
    nameStyle: s.nameStyle,
    text: textOf(s),
    originalText: s.originalText ?? null,
    proposedText: s.proposedText ?? null,
    proposedAt: s.proposedAt,
    proposedByName: r.proposedByName ?? null,
    proposalOutcome: s.proposalOutcome ?? null,
    proposalClosedAt: s.proposalClosedAt,
    editKind: s.editKind ?? null,
    editedAt: s.editedAt,
    showPhoto: s.showPhoto,
    photoUrl: photo ? fileUrl(photo, { variant: "md" }) : null,
    consentVersion: s.consentVersion,
    consentedAt: s.consentedAt,
    consentToPublish: s.consentToPublish,
    placement: { onStoriesPage: s.onStoriesPage, onTradePage: s.onTradePage, tradeSlug: s.tradeSlug, onCountryPage: s.onCountryPage, pinned: s.pinned },
    countryPage: countryPageFor(s.countryCode),
    suggestedTradeSlug: s.tradeSlug ?? guessTradeSlug(s.trade),
    reviewedByName: r.reviewedByName ?? null,
    staffNote: s.staffNote,
    cv: staffCan(ctx, "candidates.view") && r.cvCode && r.cvName ? { id: s.cvSubmissionId, code: r.cvCode, name: r.cvName } : null,
    hasAccount: s.authorUserId !== null,
  };
}

async function lockStory(tx: DbOrTx, id: string): Promise<StoryRow> {
  const [row] = await tx.select().from(workerStories).where(eq(workerStories.id, id)).for("update").limit(1);
  if (!row) throw new ActionError("This story could not be found.", { code: "not_found" });
  return row;
}

type Placement = Pick<StoryRow, "onStoriesPage" | "onTradePage" | "tradeSlug" | "onCountryPage" | "pinned">;

/** The pages staff chose, checked against the landing-page registry (a trade page needs a known trade). */
function checkPlacement(row: Pick<StoryRow, "countryCode">, input: Omit<StoryPlacementInput, "id">): Placement {
  if (input.tradeSlug && !isTradePageSlug(input.tradeSlug)) throw new ActionError("Choose a trade page from the list.", { fieldErrors: { tradeSlug: ["Choose a trade page from the list"] } });
  if (input.onTradePage && !input.tradeSlug) throw new ActionError("Choose the trade page to show it on.", { fieldErrors: { tradeSlug: ["Choose the trade page to show it on"] } });
  if (input.onCountryPage && !countryPageFor(row.countryCode)) {
    throw new ActionError("This story's country has no country page.", { fieldErrors: { onCountryPage: ["This story's country has no country page"] } });
  }
  return {
    onStoriesPage: input.onStoriesPage,
    onTradePage: input.onTradePage,
    tradeSlug: input.tradeSlug ?? null,
    onCountryPage: input.onCountryPage,
    pinned: input.onStoriesPage && input.pinned,
  };
}

const NO_PLACEMENT: Placement = { onStoriesPage: false, onTradePage: false, tradeSlug: null, onCountryPage: false, pinned: false };

const union = (...lists: string[][]) => [...new Set(lists.flat())];

/**
 * Approve (with the pages it shows on; also undoes a rejection) or reject (taken off every page; a private note says
 * why). The first time a story goes on the website the worker's account is told.
 */
export async function decideStory(ctx: StaffContext, input: StoryDecisionInput): Promise<StoryWrite & { status: WorkerStoryStatus }> {
  assertCanManage(ctx);
  return db.transaction(async (tx) => {
    const row = await lockStory(tx, input.id);
    const next = nextStoryStatus(row.status, input.decision);
    if (!next) throw new ActionError(STALE, { code: "stale" });
    const now = new Date();
    const note = input.staffNote?.trim() ? { staffNote: input.staffNote.trim() } : {};
    if (next === "approved") {
      if (!row.consentToPublish) throw new ActionError("The worker did not allow us to show this story.", { code: "no_consent" });
      const placement = checkPlacement(row, input);
      const after = { ...row, ...placement, status: next };
      const firstPublication = isPubliclyVisible(after) && !row.publishedAt;
      await tx
        .update(workerStories)
        .set({ status: next, ...placement, ...note, reviewedByUserId: ctx.user.id, reviewedAt: now, ...(firstPublication ? { publishedAt: now } : {}) })
        .where(eq(workerStories.id, row.id));
      if (firstPublication && row.authorUserId) await notifyPublished(tx, row.authorUserId, row.id);
      if (firstPublication) await onSocialSourcePublished({ type: "worker_story", id: row.id }, tx, { actorUserId: ctx.user.id });
      await audit({ action: "worker_story.approved", entityType: "worker_story", entityId: row.id, actorUserId: ctx.user.id, metadata: { from: row.status, ...placement }, tx });
      return { status: next, paths: union(storyPagePaths(row), storyPagePaths(after)) };
    }
    await tx
      .update(workerStories)
      .set({
        status: next,
        ...NO_PLACEMENT,
        ...note,
        reviewedByUserId: ctx.user.id,
        reviewedAt: now,
        ...(row.proposedText ? { proposedText: null, proposalClosedAt: now } : {}),
      })
      .where(eq(workerStories.id, row.id));
    await audit({ action: "worker_story.rejected", entityType: "worker_story", entityId: row.id, actorUserId: ctx.user.id, metadata: { from: row.status }, tx });
    return { status: next, paths: storyPagePaths(row) };
  });
}

function textInput(input: Pick<StoryTypoInput, "story" | "helped" | "advice">): WorkerStoryText {
  return { story: input.story, helped: input.helped ?? null, advice: input.advice ?? null };
}

/**
 * Fix typing mistakes in a story waiting for approval or on the website. Refused unless every change looks like a
 * slip of the keyboard (isTypoOnlyEdit: no other word, number, amount or negation); anything more needs the worker's
 * agreement. The worker's first words are kept for staff, and the public card says the office corrected spelling.
 */
export async function fixStoryTypos(ctx: StaffContext, input: StoryTypoInput): Promise<StoryWrite> {
  assertCanManage(ctx);
  return db.transaction(async (tx) => {
    const row = await lockStory(tx, input.id);
    const before = textOf(row);
    if (!before || (row.status !== "pending" && row.status !== "approved")) throw new ActionError(STALE, { code: "stale" });
    const after = textInput(input);
    if (sameText(before, after)) throw new ActionError("Nothing was changed.", { code: "unchanged" });
    if (!isTypoOnlyEdit(before, after)) throw new ActionError(TYPO_REFUSED, { code: "not_typo" });
    await tx
      .update(workerStories)
      .set({ ...after, originalText: row.originalText ?? before, editKind: row.editKind === "confirmed" ? "confirmed" : "typo", editedAt: new Date() })
      .where(eq(workerStories.id, row.id));
    await audit({ action: "worker_story.typo_fixed", entityType: "worker_story", entityId: row.id, actorUserId: ctx.user.id, tx });
    return { paths: storyPagePaths(row) };
  });
}

/**
 * Suggest a wording change before the story was ever approved. It goes live only when the worker agrees (People
 * Portal, or the check-in link staff send on WhatsApp); with no answer in stories.confirm_days the story goes back to
 * "To approve" with the worker's own words. A suggestion may drop numbers but never add or change one. The pages
 * chosen here are used when the worker agrees.
 */
export async function proposeStoryWording(ctx: StaffContext, input: StoryProposeInput): Promise<{ hasAccount: boolean }> {
  assertCanManage(ctx);
  return db.transaction(async (tx) => {
    const row = await lockStory(tx, input.id);
    const before = textOf(row);
    const next = nextStoryStatus(row.status, "propose");
    if (!next || !before) throw new ActionError("A change can only be suggested while the story waits for approval.", { code: "stale" });
    const proposed = textInput(input);
    if (sameText(before, proposed)) throw new ActionError("The suggested wording is the same as the worker's.", { code: "unchanged" });
    if (proposalAddsNumbers(before, proposed)) throw new ActionError("A suggestion cannot add or change numbers or amounts. Only the worker can write those.", { code: "numbers" });
    const placement = checkPlacement(row, input);
    const now = new Date();
    await tx
      .update(workerStories)
      .set({ status: next, proposedText: proposed, proposedAt: now, proposedByUserId: ctx.user.id, proposalOutcome: null, proposalClosedAt: null, ...placement })
      .where(eq(workerStories.id, row.id));
    if (row.authorUserId) {
      await notify({ event: "story.confirm_wording", recipients: [{ userId: row.authorUserId }], link: TALENT_STORY_PATH, dedupeKey: `story-confirm:${row.id}:${now.getTime()}` }, { tx });
    }
    await audit({ action: "worker_story.wording_proposed", entityType: "worker_story", entityId: row.id, actorUserId: ctx.user.id, tx });
    return { hasAccount: row.authorUserId !== null };
  });
}

/** Where an approved story shows (and whether it is first on /stories). */
export async function setStoryPlacement(ctx: StaffContext, input: StoryPlacementInput): Promise<StoryWrite> {
  assertCanManage(ctx);
  return db.transaction(async (tx) => {
    const row = await lockStory(tx, input.id);
    if (row.status !== "approved") throw new ActionError("Only an approved story can be placed on the website.", { code: "stale" });
    const placement = checkPlacement(row, input);
    const after = { ...row, ...placement };
    const firstPublication = isPubliclyVisible(after) && !row.publishedAt;
    const now = new Date();
    await tx
      .update(workerStories)
      .set({ ...placement, ...(firstPublication ? { publishedAt: now } : {}) })
      .where(eq(workerStories.id, row.id));
    if (firstPublication && row.authorUserId) await notifyPublished(tx, row.authorUserId, row.id);
    if (firstPublication) await onSocialSourcePublished({ type: "worker_story", id: row.id }, tx, { actorUserId: ctx.user.id });
    await audit({ action: "worker_story.placement_changed", entityType: "worker_story", entityId: row.id, actorUserId: ctx.user.id, metadata: { ...placement }, tx });
    return { paths: union(storyPagePaths(row), storyPagePaths(after)) };
  });
}

/** Remove the photo (another person in it, a document): deleted at once and the card shows no photo. */
export async function removeStoryPhoto(ctx: StaffContext, id: string): Promise<StoryWrite> {
  assertCanManage(ctx);
  return db.transaction(async (tx) => {
    const row = await lockStory(tx, id);
    if (!row.photoFileId) throw new ActionError("This story has no photo.", { code: "stale" });
    await softDeleteFile(row.photoFileId, { actorUserId: ctx.user.id, reason: "Worker story photo removed by staff", tx });
    await tx.update(workerStories).set({ photoFileId: null, showPhoto: false }).where(eq(workerStories.id, row.id));
    await audit({ action: "worker_story.photo_removed", entityType: "worker_story", entityId: row.id, actorUserId: ctx.user.id, tx });
    return { paths: storyPagePaths(row) };
  });
}

// ---------------------------------------------------------------------------
// The CV page card and the WhatsApp asks
// ---------------------------------------------------------------------------

export type CvStoryCardData = {
  departed: boolean;
  /** The CV has a check-in link (made after travel): the WhatsApp asks use it. */
  hasCheckinLink: boolean;
  story: { id: string; status: WorkerStoryStatus; live: boolean; createdAt: Date } | null;
  /** May open WhatsApp with the worker's number (candidates.view_contact). */
  canContact: boolean;
};

async function latestCheckinCode(cvSubmissionId: string): Promise<string | null> {
  const [row] = await db
    .select({ code: workerCheckins.code })
    .from(workerCheckins)
    .where(eq(workerCheckins.cvSubmissionId, cvSubmissionId))
    .orderBy(desc(workerCheckins.createdAt), desc(workerCheckins.dayMark))
    .limit(1);
  return row?.code ?? null;
}

/** The story card on the CV page (null for an unknown CV). */
export async function getCvStoryCard(ctx: StaffContext, cvSubmissionId: string): Promise<CvStoryCardData | null> {
  assertCanManage(ctx);
  const [cv] = await db.select({ status: cvSubmissions.status }).from(cvSubmissions).where(eq(cvSubmissions.id, cvSubmissionId)).limit(1);
  if (!cv) return null;
  const [[story], code] = await Promise.all([
    db.select().from(workerStories).where(eq(workerStories.cvSubmissionId, cvSubmissionId)).orderBy(desc(workerStories.createdAt), desc(workerStories.id)).limit(1),
    latestCheckinCode(cvSubmissionId),
  ]);
  return {
    departed: cv.status === "departed",
    hasCheckinLink: code !== null,
    story: story ? { id: story.id, status: story.status, live: isPubliclyVisible(story), createdAt: story.createdAt } : null,
    canContact: staffCan(ctx, "candidates.view_contact"),
  };
}

/** The language of the worker's account (verified phone), else English. */
async function accountLocale(phone: string): Promise<Locale> {
  const [row] = await db
    .select({ locale: users.locale })
    .from(users)
    .where(and(eq(users.phone, phone), isNotNull(users.phoneVerifiedAt)))
    .limit(1);
  return isLocale(row?.locale) ? row.locale : "en";
}

/**
 * "Ask for a story" (a departed worker without an active story) or "Ask to confirm" (a suggestion waiting for the
 * worker) on WhatsApp: the wa.me link to the worker's own number with the message and the story page of their latest
 * check-in link, in the worker's language. Needs candidates.manage and candidates.view_contact; the number reveal is
 * logged and the ask is audited.
 */
export async function storyWhatsappHref(ctx: StaffContext, cvSubmissionId: string, kind: "ask" | "confirm"): Promise<string> {
  if (!staffCan(ctx, ["candidates.manage", "candidates.view_contact"])) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
  const [cv] = await db
    .select({ id: cvSubmissions.id, code: cvSubmissions.code, name: cvSubmissions.name, phone: cvSubmissions.phone, status: cvSubmissions.status })
    .from(cvSubmissions)
    .where(eq(cvSubmissions.id, cvSubmissionId))
    .limit(1);
  if (!cv) throw new ActionError("This CV could not be found.", { code: "not_found" });
  const [story] = await db
    .select({ status: workerStories.status, locale: workerStories.locale })
    .from(workerStories)
    .where(and(eq(workerStories.cvSubmissionId, cv.id), inArray(workerStories.status, ["pending", "awaiting_worker", "approved"])))
    .limit(1);
  if (kind === "ask" && cv.status !== "departed") throw new ActionError("Stories are for workers at the stage Departed.", { code: "invalid_state" });
  if (kind === "ask" && story) throw new ActionError("This worker has already sent a story.", { code: "invalid_state" });
  if (kind === "confirm" && story?.status !== "awaiting_worker") throw new ActionError("No suggested change is waiting for this worker.", { code: "invalid_state" });
  const code = await latestCheckinCode(cv.id);
  if (!code) throw new ActionError("This worker has no check-in link yet. Check-in links are made after travel.", { code: "invalid_state" });
  if (await whatsappOptedOut(cv.phone, "update")) throw new ActionError("This number opted out of WhatsApp messages. Contact the worker another way.", { code: "forbidden" });
  const locale = kind === "confirm" && story ? story.locale : await accountLocale(cv.phone);
  await logDataAccess({
    actorUserId: ctx.user.id,
    subjectType: "cv_submission",
    subjectId: cv.id,
    dataCategory: "contact",
    accessType: "share",
    reason: "Worker story: WhatsApp",
    metadata: { code: cv.code, kind },
  });
  await audit({ action: kind === "ask" ? "worker_story.asked" : "worker_story.confirm_asked", entityType: "cv_submission", entityId: cv.id, actorUserId: ctx.user.id, metadata: { locale } });
  const url = absoluteUrl(checkinStoryPath(code, locale));
  return whatsappChatHref(cv.phone, storyWhatsappMessage(kind, locale, displayNameFor(cv.name, "first_name"), url));
}

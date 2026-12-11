import "server-only";

import { and, desc, eq, inArray, ne, or, sql, type SQL } from "drizzle-orm";

import { db, type DbOrTx } from "@/db";
import { countries, cvSubmissions, workerCheckins, workerStories } from "@/db/schema";
import type { WorkerStoryText } from "@/db/schema/worker-stories";
import { ActionError } from "@/lib/actions";
import { rateLimit } from "@/lib/rate-limit";
import { audit, logSecurityEvent } from "@/modules/audit";
import { FileValidationError, softDeleteFile, storeFile } from "@/modules/files";
import { recordConsent } from "@/modules/identity/consent";
import type { SessionUser } from "@/modules/identity/session";
import { notify, notifyStaff } from "@/modules/notifications";
import { featureOn } from "@/modules/settings/feature-gate";

import { storyPagePaths } from "./placement";
import { accountStoriesWhere, storyViewTarget } from "./queries";
import { displayNameFor, isPubliclyVisible, nextStoryStatus, STORY_CONSENT_VERSION, STORY_PHOTO_ACCEPT, STORIES_ADMIN_PATH, TALENT_STORY_PATH } from "./rules";
import type { StoryChoicesInput, StoryConfirmInput, StorySubmitInput, StoryWithdrawInput } from "./schemas";
import type { OwnStory, StoryOwnerReason, StoryOwnerView } from "./types";

/**
 * Worker stories, the worker's side. The writer is resolved on the server for every page and action, never from ids
 * in the request: a People Portal account through its VERIFIED phone (the most recent CV with that number, departed
 * first; adults only), or the holder of a private check-in link through the CV behind the code. A story id sent by
 * the browser must belong to that CV (or have been written by that account).
 *
 * Errors carry stable codes (rate_limited, not_eligible, already_shared, link_expired, too_large, photo_type,
 * photo_missing, verify_phone, minor, stale) that the worker pages translate (components/worker-stories/labels.ts).
 */

const CHECKIN_CODE = /^[0-9A-Z]{12}$/;
const PHOTO_TYPES = new Set(STORY_PHOTO_ACCEPT.split(","));
const PHOTO_MAX_BYTES = 4 * 1024 * 1024;
const ACTIVE = ["pending", "awaiting_worker", "approved"] as const;

/** Who is writing: a signed-in account (the caller worked out `minor` from the age gate) or a check-in link. */
export type StoryActor = { via: "portal"; user: Pick<SessionUser, "id" | "phone" | "phoneVerifiedAt">; minor: boolean } | { via: "checkin"; code: string };

export type StoryUpload = { data: Uint8Array; name: string; type: string | null };

type StoryRow = typeof workerStories.$inferSelect;
type OwnerCv = { id: string; name: string; status: string; tradeLabel: string; countryCode: string | null };

type ResolvedOwner = {
  via: "portal" | "checkin";
  code: string | null;
  userId: string | null;
  cv: OwnerCv | null;
  reason: StoryOwnerReason | null;
  story: StoryRow | null;
};

const fail = (message: string, code: string) => new ActionError(message, { code });

async function limit(key: string, max: number, windowSeconds: number): Promise<void> {
  if (!(await rateLimit(key, max, windowSeconds)).allowed) throw fail("You tried several times in a short time. Please wait a little.", "rate_limited");
}

/** A unique-constraint violation (drizzle wraps the driver error in `cause`). */
function isUniqueViolation(error: unknown, constraint: string): boolean {
  for (const c of [error, (error as { cause?: unknown } | null)?.cause]) {
    if (c && typeof c === "object" && (c as { code?: unknown }).code === "23505") {
      const name = (c as { constraint?: unknown }).constraint;
      return name === undefined || name === constraint;
    }
  }
  return false;
}

const CV_COLUMNS = { id: cvSubmissions.id, name: cvSubmissions.name, status: cvSubmissions.status, tradeLabel: cvSubmissions.tradeLabel, countryCode: cvSubmissions.preferredCountryCode };

async function latestStory(where: SQL | undefined): Promise<StoryRow | null> {
  if (!where) return null;
  const [row] = await db.select().from(workerStories).where(where).orderBy(desc(workerStories.createdAt), desc(workerStories.id)).limit(1);
  return row ?? null;
}

/** The writer behind a request (null: unknown check-in code). */
async function resolveOwner(actor: StoryActor): Promise<ResolvedOwner | null> {
  if (actor.via === "checkin") {
    const code = actor.code.trim().toUpperCase();
    if (!CHECKIN_CODE.test(code)) return null;
    const [cv] = await db.select(CV_COLUMNS).from(workerCheckins).innerJoin(cvSubmissions, eq(cvSubmissions.id, workerCheckins.cvSubmissionId)).where(eq(workerCheckins.code, code)).limit(1);
    if (!cv) return null;
    const story = await latestStory(eq(workerStories.cvSubmissionId, cv.id));
    return { via: "checkin", code, userId: null, cv, reason: cv.status === "departed" ? null : "not_eligible", story };
  }
  const { user } = actor;
  const phone = user.phone && user.phoneVerifiedAt ? user.phone : null;
  const [cv] = phone
    ? await db
        .select(CV_COLUMNS)
        .from(cvSubmissions)
        .where(eq(cvSubmissions.phone, phone))
        .orderBy(desc(sql`(${cvSubmissions.status} = 'departed')`), desc(sql`coalesce(${cvSubmissions.statusChangedAt}, ${cvSubmissions.createdAt})`), desc(cvSubmissions.id))
        .limit(1)
    : [];
  const story = await latestStory(cv ? or(eq(workerStories.authorUserId, user.id), eq(workerStories.cvSubmissionId, cv.id)) : eq(workerStories.authorUserId, user.id));
  const reason: StoryOwnerReason | null = !phone ? "verify_phone" : actor.minor ? "minor" : !cv || cv.status !== "departed" ? "not_eligible" : null;
  return { via: "portal", code: null, userId: user.id, cv: cv ?? null, reason, story };
}

function isActive(story: StoryRow | null): boolean {
  return Boolean(story && (ACTIVE as readonly string[]).includes(story.status));
}

function textOf(row: Pick<StoryRow, "story" | "helped" | "advice">): WorkerStoryText | null {
  return row.story ? { story: row.story, helped: row.helped, advice: row.advice } : null;
}

async function toOwnStory(row: StoryRow, on: boolean): Promise<OwnStory> {
  const live = on && isPubliclyVisible(row);
  return {
    id: row.id,
    status: row.status,
    live,
    view: live ? await storyViewTarget(row) : null,
    locale: row.locale,
    nameStyle: row.nameStyle,
    displayName: row.displayName,
    text: textOf(row),
    proposedText: row.proposedText ?? null,
    hasPhoto: Boolean(row.photoFileId),
    showPhoto: row.showPhoto,
    createdAt: row.createdAt,
  };
}

async function viewOf(owner: ResolvedOwner, on: boolean): Promise<StoryOwnerView> {
  const name = owner.cv?.name ?? "";
  return {
    via: owner.via,
    code: owner.code,
    firstName: displayNameFor(name, "first_name"),
    names: { firstName: displayNameFor(name, "first_name"), initials: displayNameFor(name, "initials") },
    eligible: owner.reason === null && owner.cv !== null && !isActive(owner.story),
    reason: owner.reason,
    defaults: { trade: owner.cv?.tradeLabel ?? "", countryCode: owner.cv?.countryCode ?? null },
    story: owner.story ? await toOwnStory(owner.story, on) : null,
  };
}

/** What the story page shows to this writer (null: unknown check-in code). */
export async function getStoryOwnerView(actor: StoryActor): Promise<StoryOwnerView | null> {
  const [owner, on] = await Promise.all([resolveOwner(actor), featureOn("site.worker_stories")]);
  return owner ? await viewOf(owner, on) : null;
}

/** People Portal home card: "share" for an eligible worker without a story, "confirm" while a suggestion waits. */
export async function storyHomeState(user: Pick<SessionUser, "id" | "phone" | "phoneVerifiedAt">): Promise<"share" | "confirm" | null> {
  const owner = await resolveOwner({ via: "portal", user, minor: false });
  if (!owner) return null;
  if (owner.story?.status === "awaiting_worker") return "confirm";
  return owner.reason === null && owner.cv && !owner.story ? "share" : null;
}

/** Check-in page card: whether the CV behind the code has a story (any state), or null for an unknown code. */
export async function checkinHasStory(code: string): Promise<boolean | null> {
  const owner = await resolveOwner({ via: "checkin", code });
  return owner ? owner.story !== null : null;
}

async function limitWriter(owner: ResolvedOwner): Promise<void> {
  if (owner.code) await limit(`story:checkin:${owner.code}`, 20, 60 * 60);
  else if (owner.userId) await limit(`story:user:${owner.userId}`, 20, 60 * 60);
}

/** The writer's story with this id, locked (the id must belong to the writer's CV or account). */
async function lockOwnStory(tx: DbOrTx, owner: ResolvedOwner, storyId: string): Promise<StoryRow> {
  const owned = owner.userId && owner.cv ? or(eq(workerStories.cvSubmissionId, owner.cv.id), eq(workerStories.authorUserId, owner.userId)) : owner.userId ? eq(workerStories.authorUserId, owner.userId) : owner.cv ? eq(workerStories.cvSubmissionId, owner.cv.id) : undefined;
  if (!owned) throw fail("This story could not be found.", "stale");
  const [row] = await tx.select().from(workerStories).where(and(eq(workerStories.id, storyId), owned)).for("update").limit(1);
  if (!row) throw fail("This story could not be found.", "stale");
  return row;
}

async function ownerOrFail(actor: StoryActor): Promise<ResolvedOwner> {
  const owner = await resolveOwner(actor);
  if (!owner) throw fail("This link is not valid any more.", "link_expired");
  return owner;
}

// ---------------------------------------------------------------------------
// Sending a story
// ---------------------------------------------------------------------------

/**
 * Save a new story (status pending until staff approve it). Honeypot hits are dropped silently. Rate limited per
 * network and per CV. One active story per CV: the CV row is locked while checking and the partial unique index is the
 * final guard. The photo is stored (private, metadata stripped) only when "show my photo" is ticked. The consent is
 * kept on the row (with the text version) and, for accounts, in the consent ledger. Audited and announced to staff
 * without the text or the name.
 */
export async function submitStory(actor: StoryActor, input: StorySubmitInput, photo: StoryUpload | null, meta: { ipHash: string | null }): Promise<{ storyId: string | null }> {
  if (input.website?.trim()) {
    await logSecurityEvent({ type: "form_honeypot_triggered", severity: "info", metadata: { form: "worker_story" } });
    return { storyId: null };
  }
  if (meta.ipHash) {
    await limit(`story:ip:${meta.ipHash}`, 10, 10 * 60);
    await limit(`story:ip-day:${meta.ipHash}`, 40, 24 * 60 * 60);
  }
  const owner = await ownerOrFail(actor);
  if (owner.reason === "verify_phone") throw fail("Verify your mobile number first.", "verify_phone");
  if (owner.reason === "minor") throw fail("Stories are for adults.", "minor");
  if (owner.reason || !owner.cv) throw fail("Stories are for workers who travelled abroad with us.", "not_eligible");
  const cvId = owner.cv.id;
  await limit(`story:cv:${cvId}`, 5, 60 * 60);

  const upload = input.showPhoto ? photo : null;
  if (input.showPhoto && !upload?.data.byteLength) throw new ActionError("Choose a photo.", { code: "photo_missing", fieldErrors: { photo: ["error.photo_missing"] } });
  if (upload && upload.data.byteLength > PHOTO_MAX_BYTES) throw new ActionError("The photo is too large.", { code: "too_large", fieldErrors: { photo: ["error.too_large"] } });
  if (upload?.type && !PHOTO_TYPES.has(upload.type)) throw new ActionError("Choose a JPG, PNG or WebP photo.", { code: "photo_type", fieldErrors: { photo: ["error.photo_type"] } });
  let countryName = "";
  if (input.countryCode) {
    const [country] = await db
      .select({ name: countries.name })
      .from(countries)
      .where(and(eq(countries.code, input.countryCode), eq(countries.isActive, true)))
      .limit(1);
    if (!country) throw new ActionError("Choose a country from the list.", { code: "country", fieldErrors: { countryCode: ["error.country"] } });
    countryName = country.name;
  }

  try {
    return await db.transaction(async (tx) => {
      const [cv] = await tx.select({ id: cvSubmissions.id, name: cvSubmissions.name, status: cvSubmissions.status }).from(cvSubmissions).where(eq(cvSubmissions.id, cvId)).for("update").limit(1);
      if (!cv || cv.status !== "departed") throw fail("Stories are for workers who travelled abroad with us.", "not_eligible");
      const [active] = await tx
        .select({ id: workerStories.id })
        .from(workerStories)
        .where(and(eq(workerStories.cvSubmissionId, cv.id), inArray(workerStories.status, [...ACTIVE])))
        .limit(1);
      if (active) throw fail("You have already sent a story.", "already_shared");
      const displayName = displayNameFor(cv.name, input.nameStyle);
      if (!displayName) throw fail("Stories are for workers who travelled abroad with us.", "not_eligible");

      let photoFileId: string | null = null;
      if (upload) {
        try {
          const stored = await storeFile({
            data: upload.data,
            originalName: upload.name || "photo.jpg",
            declaredMimeType: upload.type,
            purpose: "worker_story_photo",
            ownerUserId: owner.userId,
            visibility: "private",
            metadata: { source: "worker_story", cvSubmissionId: cv.id },
            tx,
          });
          photoFileId = stored.id;
        } catch (error) {
          if (error instanceof FileValidationError) {
            const code = error.code === "too_large" ? "too_large" : "photo_type";
            throw new ActionError(error.message, { code, fieldErrors: { photo: [`error.${code}`] } });
          }
          throw error;
        }
      }

      const now = new Date();
      const [row] = await tx
        .insert(workerStories)
        .values({
          cvSubmissionId: cv.id,
          authorUserId: owner.userId,
          source: owner.via === "portal" ? "talent_portal" : "checkin_link",
          locale: input.locale,
          status: "pending",
          nameStyle: input.nameStyle,
          displayName,
          trade: input.trade,
          countryCode: input.countryCode ?? null,
          story: input.story,
          helped: input.helped ?? null,
          advice: input.advice ?? null,
          photoFileId,
          showPhoto: Boolean(photoFileId),
          consentToPublish: true,
          consentVersion: STORY_CONSENT_VERSION,
          consentedAt: now,
          ipHash: meta.ipHash,
        })
        .returning({ id: workerStories.id, source: workerStories.source });
      const storyId = row!.id;
      if (owner.userId) {
        await recordConsent(
          { userId: owner.userId, purpose: "testimonial_publication", granted: true, source: "worker_story", policyVersion: STORY_CONSENT_VERSION, contextType: "worker_story", contextId: storyId },
          tx,
        );
      }
      await audit({
        action: "worker_story.received",
        entityType: "worker_story",
        entityId: storyId,
        actorUserId: owner.userId,
        actorType: owner.userId ? "user" : "anonymous",
        metadata: { cvSubmissionId: cv.id, source: row!.source, locale: input.locale, photo: Boolean(photoFileId) },
        tx,
      });
      await notifyStaff(
        {
          event: "story.received",
          permission: "candidates.manage",
          data: { trade: input.trade, country: countryName, via: owner.via === "portal" ? "People Portal account" : "check-in link" },
          link: `${STORIES_ADMIN_PATH}?tab=pending`,
          dedupeKey: `story-received:${storyId}`,
        },
        { tx },
      );
      return { storyId };
    });
  } catch (error) {
    if (isUniqueViolation(error, "worker_stories_active_cv_uq")) throw fail("You have already sent a story.", "already_shared");
    throw error;
  }
}

// ---------------------------------------------------------------------------
// Changing choices, answering a suggestion, withdrawing
// ---------------------------------------------------------------------------

export type StoryChange = { paths: string[] };

/** "How my name shows" and "show my photo", effective at once. The name is made again from the CV name. */
export async function setStoryChoices(actor: StoryActor, input: StoryChoicesInput): Promise<StoryChange> {
  const owner = await ownerOrFail(actor);
  await limitWriter(owner);
  return db.transaction(async (tx) => {
    const row = await lockOwnStory(tx, owner, input.storyId);
    if (row.status === "withdrawn") throw fail("This story was removed.", "stale");
    if (input.showPhoto && !row.photoFileId) throw new ActionError("There is no photo.", { code: "photo_missing", fieldErrors: { showPhoto: ["error.photo_missing"] } });
    const [cv] = await tx.select({ name: cvSubmissions.name }).from(cvSubmissions).where(eq(cvSubmissions.id, row.cvSubmissionId)).limit(1);
    const displayName = cv ? displayNameFor(cv.name, input.nameStyle) : "";
    if (!displayName) throw fail("This story could not be changed.", "stale");
    await tx.update(workerStories).set({ nameStyle: input.nameStyle, displayName, showPhoto: input.showPhoto }).where(eq(workerStories.id, row.id));
    await audit({
      action: "worker_story.choices_changed",
      entityType: "worker_story",
      entityId: row.id,
      actorUserId: owner.userId,
      actorType: owner.userId ? "user" : "anonymous",
      metadata: { nameStyle: input.nameStyle, showPhoto: input.showPhoto },
      tx,
    });
    return { paths: storyPagePaths(row) };
  });
}

/**
 * The worker agrees to the office's suggested wording (it replaces the text, the worker's first words are kept for
 * staff, the story is approved and goes on the pages staff chose) or keeps their own words (back to "To approve").
 */
export async function answerStoryWording(actor: StoryActor, input: StoryConfirmInput): Promise<StoryChange & { status: "approved" | "pending" }> {
  const owner = await ownerOrFail(actor);
  await limitWriter(owner);
  return db.transaction(async (tx) => {
    const row = await lockOwnStory(tx, owner, input.storyId);
    const next = nextStoryStatus(row.status, input.decision === "accept" ? "accept_wording" : "decline_wording");
    if (!next || !row.proposedText) throw fail("Your story was changed in the meantime.", "stale");
    const now = new Date();
    if (next === "approved") {
      const proposed = row.proposedText;
      const visible = isPubliclyVisible({ ...row, status: "approved" });
      const firstPublication = visible && !row.publishedAt;
      await tx
        .update(workerStories)
        .set({
          status: "approved",
          story: proposed.story,
          helped: proposed.helped,
          advice: proposed.advice,
          originalText: row.originalText ?? textOf(row),
          editKind: "confirmed",
          editedAt: now,
          proposedText: null,
          proposalOutcome: null,
          proposalClosedAt: now,
          ...(firstPublication ? { publishedAt: now } : {}),
        })
        .where(eq(workerStories.id, row.id));
      if (firstPublication && row.authorUserId) await notifyPublished(tx, row.authorUserId, row.id);
    } else {
      await tx.update(workerStories).set({ status: "pending", proposedText: null, proposalOutcome: "declined", proposalClosedAt: now }).where(eq(workerStories.id, row.id));
    }
    await audit({
      action: next === "approved" ? "worker_story.wording_accepted" : "worker_story.wording_declined",
      entityType: "worker_story",
      entityId: row.id,
      actorUserId: owner.userId,
      actorType: owner.userId ? "user" : "anonymous",
      tx,
    });
    return { status: next === "approved" ? "approved" : "pending", paths: storyPagePaths(row) };
  });
}

/** "Your story is on our website" to the account that wrote it (first publication only). */
export async function notifyPublished(tx: DbOrTx, userId: string, storyId: string): Promise<void> {
  await notify({ event: "story.published", recipients: [{ userId }], link: TALENT_STORY_PATH, dedupeKey: `story-published:${storyId}` }, { tx });
}

/**
 * Erase a story at once: the text, the name, the first words, a suggestion and the photo (soft-deleted; the bytes are
 * purged by files.purge), every placement and the consent. The row stays as a short tombstone for staff until the
 * daily task deletes it. Staff are told when it had been on the website (posters or posts made from it come down
 * too).
 */
async function eraseStory(tx: DbOrTx, row: StoryRow, by: { userId: string | null; actorType: "user" | "anonymous" | "system"; reason: string }): Promise<void> {
  const now = new Date();
  if (row.photoFileId) await softDeleteFile(row.photoFileId, { actorUserId: by.userId, reason: by.reason, tx });
  await tx
    .update(workerStories)
    .set({
      status: "withdrawn",
      story: null,
      helped: null,
      advice: null,
      displayName: null,
      originalText: null,
      proposedText: null,
      ...(row.proposedText ? { proposalClosedAt: now } : {}),
      photoFileId: null,
      showPhoto: false,
      consentToPublish: false,
      onStoriesPage: false,
      onTradePage: false,
      onCountryPage: false,
      pinned: false,
      withdrawnAt: now,
    })
    .where(eq(workerStories.id, row.id));
  await audit({
    action: "worker_story.withdrawn",
    entityType: "worker_story",
    entityId: row.id,
    actorUserId: by.userId,
    actorType: by.actorType,
    metadata: { from: row.status, wasPublished: row.publishedAt !== null, reason: by.reason },
    tx,
  });
  if (row.publishedAt) {
    await notifyStaff(
      { event: "story.withdrawn", permission: "candidates.manage", data: { trade: row.trade }, link: `${STORIES_ADMIN_PATH}?tab=closed`, dedupeKey: `story-withdrawn:${row.id}` },
      { tx },
    );
  }
}

/** The worker removes their story (works while the switch is off too). Removing it twice is not an error. */
export async function withdrawStory(actor: StoryActor, input: StoryWithdrawInput): Promise<StoryChange> {
  const owner = await ownerOrFail(actor);
  await limitWriter(owner);
  return db.transaction(async (tx) => {
    const row = await lockOwnStory(tx, owner, input.storyId);
    if (row.status === "withdrawn") return { paths: [] };
    await eraseStory(tx, row, { userId: owner.userId, actorType: owner.userId ? "user" : "anonymous", reason: "Withdrawn by the worker" });
    if (row.authorUserId) {
      await recordConsent(
        { userId: row.authorUserId, purpose: "testimonial_publication", granted: false, source: "worker_story", policyVersion: row.consentVersion, contextType: "worker_story", contextId: row.id },
        tx,
      );
    }
    return { paths: storyPagePaths(row) };
  });
}

/**
 * Account erasure (src/modules/privacy/erasure.ts): every story the account answers for is withdrawn the same way,
 * inside the erasure transaction and before it clears the phone: the ones it wrote, and those of CVs with its
 * verified phone number (also stories sent from a check-in link; see accountStoriesWhere). Returns how many were
 * withdrawn.
 */
export async function withdrawStoriesOfUser(userId: string, opts: { tx: DbOrTx; actor: "privacy" }): Promise<number> {
  const rows = await opts.tx
    .select()
    .from(workerStories)
    .where(and(await accountStoriesWhere(userId, opts.tx), ne(workerStories.status, "withdrawn")))
    .for("update");
  for (const row of rows) await eraseStory(opts.tx, row, { userId: null, actorType: "system", reason: "Account erased (data request)" });
  return rows.length;
}

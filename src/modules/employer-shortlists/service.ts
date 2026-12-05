import "server-only";

import { and, eq, inArray, isNotNull, max, sql } from "drizzle-orm";

import { db, type DbOrTx } from "@/db";
import { auditLogs, candidateProfiles, cvSubmissions, employerShortlistItems, employerShortlists, users } from "@/db/schema";
import type { EmployerShortlistDetailLevel, ShortlistConsentMethod } from "@/db/schema/employer-shortlists";
import type { RequirementStatus } from "@/db/schema/operations";
import { ActionError } from "@/lib/actions";
import { nextCode } from "@/lib/codes";
import { env } from "@/lib/env";
import { formatDate } from "@/lib/format";
import { rateLimit } from "@/lib/rate-limit";
import { audit, logDataAccess } from "@/modules/audit";
import { candidateIsMinorSql } from "@/modules/candidates/minor-sql";
import { assertCanSendWorkers } from "@/modules/employer-watch/guard";
import { requireUploadedFile, softDeleteFile } from "@/modules/files";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { notify } from "@/modules/notifications";
import { conflictError, forbiddenError, invalidStateError, notFoundError, validationError, withConstraintMessages } from "@/modules/organizations/errors";
import { featureOn } from "@/modules/settings/feature-gate";

import { CLOSED_REQUIREMENT_STATUSES, DELIVERING_STATUSES, MANAGE_PERMISSIONS, MAX_ITEMS, MAX_NUMBER, RATE_LIMITS, SHORTLIST_FEATURE } from "./constants";
import { buildShortlistPack, type ShortlistPack } from "./pack";
import { defaultExperienceSummary, defaultTrade, extendExpiry, issueInstant, linkState, nextNumbers, shareExpiry, shareProblems, trustText } from "./rules";
import { parsePersonKey, type CreateShortlistInput, type ItemUpdateInput, type ShareInput, type ShortlistUpdateInput } from "./schemas";
import { shortlistLink } from "./tokens";
import { loadShortlistRequirement, loadShortlistView, requirementTrust } from "./view";

/**
 * Staff writes on shortlists. Every function re-checks requirements.view + recruitment.manage and the switch, loads the
 * shortlist (locked) and its requirement by id (never trusting ids from the form), runs in one transaction and writes
 * an audit row without names, card texts, notes, email addresses or tokens. Sharing needs confirmed agreement for every
 * person, a requirement in delivery, and passes the employer watch guard (Do not send blocks share, extend, copy and
 * email). "Full" details need a trusted employer (rules.employerTrust).
 */

type ShortlistRow = typeof employerShortlists.$inferSelect;
type ItemRow = typeof employerShortlistItems.$inferSelect;

function manageOnly(ctx: StaffContext): void {
  if (!staffCan(ctx, [...MANAGE_PERMISSIONS])) throw forbiddenError();
}

async function assertOn(): Promise<void> {
  if (!(await featureOn(SHORTLIST_FEATURE))) throw new ActionError("Shortlist links are switched off at the moment (Settings, Modules).", { code: "feature_off" });
}

async function guard(ctx: StaffContext): Promise<void> {
  manageOnly(ctx);
  await assertOn();
}

/** Friendly errors for the CHECK and unique constraints (zod catches these first; this is the safety net). */
const constraintErrors = (): Record<string, ActionError> => ({
  employer_shortlists_code_uq: conflictError("Please try again."),
  employer_shortlists_title_chk: validationError("Check the name of the shortlist.", { title: ["Use 1 to 120 characters"] }),
  employer_shortlists_message_chk: validationError("The message is too long.", { messageToEmployer: ["Use up to 1000 characters"] }),
  employer_shortlist_items_number_uq: conflictError("Someone else changed this shortlist at the same time. Reload the page and try again."),
  employer_shortlist_items_cv_uq: conflictError("This person is already on this shortlist."),
  employer_shortlist_items_candidate_uq: conflictError("This person is already on this shortlist."),
  employer_shortlist_items_trade_chk: validationError("Check the trade.", { trade: ["Use 1 to 80 characters"] }),
  employer_shortlist_items_experience_chk: validationError("The experience text is too long.", { experienceSummary: ["Use up to 300 characters"] }),
  employer_shortlist_items_assessment_chk: validationError("The assessment note is too long.", { assessmentNote: ["Use up to 300 characters"] }),
});

async function lockShortlist(tx: DbOrTx, id: string): Promise<ShortlistRow> {
  const [row] = await tx.select().from(employerShortlists).where(eq(employerShortlists.id, id)).for("update").limit(1);
  if (!row) throw notFoundError("This shortlist could not be found. It may have been deleted.");
  return row;
}

/** The item and its shortlist (locked: numbers and sharing stay consistent). */
async function lockItem(tx: DbOrTx, id: string): Promise<{ item: ItemRow; shortlist: ShortlistRow }> {
  const [found] = await tx.select({ shortlistId: employerShortlistItems.shortlistId }).from(employerShortlistItems).where(eq(employerShortlistItems.id, id)).limit(1);
  if (!found) throw notFoundError("This person is no longer on the shortlist. Reload the page.");
  const shortlist = await lockShortlist(tx, found.shortlistId);
  const [item] = await tx.select().from(employerShortlistItems).where(eq(employerShortlistItems.id, id)).limit(1);
  if (!item) throw notFoundError("This person is no longer on the shortlist. Reload the page.");
  return { item, shortlist };
}

async function requirementOf(tx: DbOrTx, shortlist: Pick<ShortlistRow, "requirementId">) {
  return loadShortlistRequirement(shortlist.requirementId, tx);
}

function auditFor(ctx: StaffContext, shortlist: Pick<ShortlistRow, "id" | "requirementId">, organizationId: string | null, action: string, metadata: Record<string, unknown>, tx: DbOrTx) {
  return audit({ action, entityType: "employer_shortlist", entityId: shortlist.id, organizationId, actorUserId: ctx.user.id, metadata: { requirementId: shortlist.requirementId, ...metadata }, tx });
}

function assertNotClosed(status: RequirementStatus): void {
  if (CLOSED_REQUIREMENT_STATUSES.includes(status)) throw invalidStateError("This requirement is filled, cancelled or closed, so its shortlists cannot change.");
}

// ---------------------------------------------------------------------------------------------------------------------
// Shortlists
// ---------------------------------------------------------------------------------------------------------------------

export async function createShortlist(ctx: StaffContext, input: CreateShortlistInput): Promise<{ id: string; requirementId: string }> {
  await guard(ctx);
  return withConstraintMessages(
    () =>
      db.transaction(async (tx) => {
        const requirement = await loadShortlistRequirement(input.requirementId, tx).catch(() => null);
        if (!requirement) throw notFoundError("This requirement could not be found.");
        assertNotClosed(requirement.status);
        const code = await nextCode("SHL", { tx });
        const [row] = await tx
          .insert(employerShortlists)
          .values({ code, requirementId: requirement.id, title: input.title, messageToEmployer: input.messageToEmployer || null, createdByUserId: ctx.user.id })
          .returning({ id: employerShortlists.id });
        await auditFor(ctx, { id: row!.id, requirementId: requirement.id }, requirement.organizationId, "employer_shortlist.created", { code }, tx);
        return { id: row!.id, requirementId: requirement.id };
      }),
    constraintErrors(),
  );
}

export async function updateShortlist(ctx: StaffContext, input: ShortlistUpdateInput): Promise<{ requirementId: string }> {
  await guard(ctx);
  return withConstraintMessages(
    () =>
      db.transaction(async (tx) => {
        const s = await lockShortlist(tx, input.id);
        const requirement = await requirementOf(tx, s);
        const values = { title: input.title, messageToEmployer: input.messageToEmployer || null };
        const changed = (["title", "messageToEmployer"] as const).filter((k) => values[k] !== s[k]);
        await tx.update(employerShortlists).set(values).where(eq(employerShortlists.id, s.id));
        await auditFor(ctx, s, requirement.organizationId, "employer_shortlist.updated", { changed }, tx);
        return { requirementId: s.requirementId };
      }),
    constraintErrors(),
  );
}

/** Only a shortlist that was never shared can be deleted (a shared one is stopped instead, so its history stays). */
export async function deleteDraftShortlist(ctx: StaffContext, id: string): Promise<{ requirementId: string }> {
  await guard(ctx);
  return db.transaction(async (tx) => {
    const s = await lockShortlist(tx, id);
    if (s.status !== "draft" || s.linkVersion > 0) throw invalidStateError("A shortlist that was shared cannot be deleted. Stop its link instead.");
    const requirement = await requirementOf(tx, s);
    const copies = await tx.select({ fileId: employerShortlistItems.cvCopyFileId }).from(employerShortlistItems).where(and(eq(employerShortlistItems.shortlistId, s.id), isNotNull(employerShortlistItems.cvCopyFileId)));
    await tx.delete(employerShortlists).where(eq(employerShortlists.id, s.id));
    for (const c of copies) await softDeleteFile(c.fileId!, { actorUserId: ctx.user.id, reason: "Employer shortlist deleted", tx });
    await auditFor(ctx, s, requirement.organizationId, "employer_shortlist.deleted", { code: s.code }, tx);
    return { requirementId: s.requirementId };
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// People
// ---------------------------------------------------------------------------------------------------------------------

/**
 * "Candidate N" numbers are never reused in a shortlist: the highest number still on it, or one removed before (the
 * removal audit keeps the number). An employer page left open can never send an answer about a new person.
 */
async function highestNumberEver(tx: DbOrTx, shortlistId: string): Promise<number> {
  const [current] = await tx.select({ n: max(employerShortlistItems.number) }).from(employerShortlistItems).where(eq(employerShortlistItems.shortlistId, shortlistId));
  const [removed] = await tx
    .select({ n: sql<number | null>`max((${auditLogs.metadata}->>'number')::int)` })
    .from(auditLogs)
    .where(and(eq(auditLogs.entityType, "employer_shortlist"), eq(auditLogs.entityId, shortlistId), eq(auditLogs.action, "employer_shortlist.person_removed")));
  return Math.max(current?.n ?? 0, Number(removed?.n ?? 0) || 0);
}

/**
 * Add CVs and candidate profiles (people already on the shortlist are skipped). Profiles of minors are refused. The
 * trade on the new card comes from what the worker typed, without any text that carries a phone number or email.
 */
export async function addPeople(ctx: StaffContext, input: { shortlistId: string; people: string[] }): Promise<{ requirementId: string; added: number; skipped: number }> {
  await guard(ctx);
  const refs = [...new Map(input.people.map(parsePersonKey).filter((r) => r !== null).map((r) => [`${r.kind}:${r.id}`, r])).values()];
  if (!refs.length) throw validationError("Tick at least one person.", { people: ["Tick at least one person"] });
  return withConstraintMessages(
    () =>
      db.transaction(async (tx) => {
        const s = await lockShortlist(tx, input.shortlistId);
        const requirement = await requirementOf(tx, s);
        assertNotClosed(requirement.status);
        const existing = await tx.select({ cv: employerShortlistItems.cvSubmissionId, profile: employerShortlistItems.candidateId }).from(employerShortlistItems).where(eq(employerShortlistItems.shortlistId, s.id));
        const have = new Set(existing.map((e) => (e.profile ? `profile:${e.profile}` : `cv:${e.cv}`)));
        const fresh = refs.filter((r) => !have.has(`${r.kind}:${r.id}`));
        if (existing.length + fresh.length > MAX_ITEMS) throw invalidStateError(`A shortlist holds up to ${MAX_ITEMS} people. ${Math.max(0, MAX_ITEMS - existing.length)} more fit on this one.`);

        const cvIds = fresh.filter((r) => r.kind === "cv").map((r) => r.id);
        const profileIds = fresh.filter((r) => r.kind === "profile").map((r) => r.id);
        const [cvs, profiles] = await Promise.all([
          cvIds.length
            ? tx
                .select({ id: cvSubmissions.id, trade: cvSubmissions.tradeLabel, years: cvSubmissions.experienceYears, abroad: cvSubmissions.experienceAbroadYears, india: cvSubmissions.experienceIndiaYears })
                .from(cvSubmissions)
                .where(inArray(cvSubmissions.id, cvIds))
            : Promise.resolve([]),
          profileIds.length
            ? tx
                .select({
                  id: candidateProfiles.id,
                  currentJobTitle: candidateProfiles.currentJobTitle,
                  preferredRoles: candidateProfiles.preferredRoles,
                  headline: candidateProfiles.headline,
                  months: candidateProfiles.totalExperienceMonths,
                  usable: sql<boolean>`(${candidateProfiles.deletedAt} is null and ${users.status} = 'active')`,
                  minor: sql<boolean>`coalesce(${candidateIsMinorSql}, false)`,
                })
                .from(candidateProfiles)
                .innerJoin(users, eq(users.id, candidateProfiles.userId))
                .where(inArray(candidateProfiles.id, profileIds))
            : Promise.resolve([]),
        ]);
        if (cvs.length !== cvIds.length || profiles.length !== profileIds.length || profiles.some((p) => !p.usable)) throw notFoundError("Some of the people could not be found. Reload the page and choose again.");
        if (profiles.some((p) => p.minor)) throw invalidStateError("People under 18 cannot be put forward to an employer for overseas work.");

        const numbers = nextNumbers(await highestNumberEver(tx, s.id), fresh.length);
        if ((numbers[numbers.length - 1] ?? 0) > MAX_NUMBER) throw invalidStateError("This shortlist has used all its candidate numbers. Make a new shortlist.");
        const values = fresh.map((r, i) => {
          const base = { shortlistId: s.id, number: numbers[i]!, includeDocuments: true, addedByUserId: ctx.user.id };
          if (r.kind === "cv") {
            const cv = cvs.find((c) => c.id === r.id)!;
            return { ...base, cvSubmissionId: cv.id, trade: defaultTrade([cv.trade]), experienceSummary: defaultExperienceSummary({ abroadYears: cv.abroad, indiaYears: cv.india, totalYears: cv.years }) };
          }
          const p = profiles.find((c) => c.id === r.id)!;
          return { ...base, candidateId: p.id, trade: defaultTrade([p.currentJobTitle, ...p.preferredRoles, p.headline]), experienceSummary: defaultExperienceSummary({ totalMonths: p.months }) };
        });
        const inserted = values.length ? await tx.insert(employerShortlistItems).values(values).onConflictDoNothing().returning({ number: employerShortlistItems.number }) : [];
        await auditFor(ctx, s, requirement.organizationId, "employer_shortlist.people_added", { numbers: inserted.map((r) => r.number), cvs: cvIds.length, profiles: profileIds.length }, tx);
        return { requirementId: s.requirementId, added: inserted.length, skipped: refs.length - inserted.length };
      }),
    constraintErrors(),
  );
}

const ITEM_FIELDS = ["trade", "experienceSummary", "assessmentNote", "includeDocuments"] as const;

export async function updateItem(ctx: StaffContext, input: ItemUpdateInput): Promise<{ requirementId: string; shortlistId: string }> {
  await guard(ctx);
  return withConstraintMessages(
    () =>
      db.transaction(async (tx) => {
        const { item, shortlist } = await lockItem(tx, input.id);
        const requirement = await requirementOf(tx, shortlist);
        const values = { trade: input.trade, experienceSummary: input.experienceSummary || null, assessmentNote: input.assessmentNote || null, includeDocuments: input.includeDocuments };
        const changed = ITEM_FIELDS.filter((k) => values[k] !== item[k]);
        await tx.update(employerShortlistItems).set(values).where(eq(employerShortlistItems.id, item.id));
        await auditFor(ctx, shortlist, requirement.organizationId, "employer_shortlist.person_updated", { number: item.number, changed }, tx);
        return { requirementId: shortlist.requirementId, shortlistId: shortlist.id };
      }),
    constraintErrors(),
  );
}

/** Staff confirm the worker agreed to be put forward to this employer (evidence on the item; the consent ledger is not written). */
export async function confirmConsent(ctx: StaffContext, input: { id: string; method: ShortlistConsentMethod }): Promise<{ requirementId: string; shortlistId: string }> {
  await guard(ctx);
  return db.transaction(async (tx) => {
    const { item, shortlist } = await lockItem(tx, input.id);
    const requirement = await requirementOf(tx, shortlist);
    await tx.update(employerShortlistItems).set({ consentMethod: input.method, consentAt: new Date(), consentByUserId: ctx.user.id }).where(eq(employerShortlistItems.id, item.id));
    await auditFor(ctx, shortlist, requirement.organizationId, "employer_shortlist.consent_confirmed", { number: item.number, method: input.method }, tx);
    return { requirementId: shortlist.requirementId, shortlistId: shortlist.id };
  });
}

/** Link the CV copy without contact details (the caller's own shortlist_cv upload); a replaced copy is soft-deleted. */
export async function setCvCopy(ctx: StaffContext, input: { id: string; fileId: string }): Promise<{ requirementId: string; shortlistId: string }> {
  await guard(ctx);
  return db.transaction(async (tx) => {
    const { item, shortlist } = await lockItem(tx, input.id);
    const requirement = await requirementOf(tx, shortlist);
    const file = await requireUploadedFile(input.fileId, { purposes: ["shortlist_cv"], ownerUserId: ctx.user.id }, tx);
    if (file.id === item.cvCopyFileId) return { requirementId: shortlist.requirementId, shortlistId: shortlist.id };
    const [used] = await tx.select({ id: employerShortlistItems.id }).from(employerShortlistItems).where(eq(employerShortlistItems.cvCopyFileId, file.id)).limit(1);
    if (used) throw conflictError("This file is already used for another person. Upload it again.", { fileId: ["Upload the file again"] });
    await tx.update(employerShortlistItems).set({ cvCopyFileId: file.id }).where(eq(employerShortlistItems.id, item.id));
    if (item.cvCopyFileId) await softDeleteFile(item.cvCopyFileId, { actorUserId: ctx.user.id, reason: "Shortlist CV copy replaced", tx });
    await auditFor(ctx, shortlist, requirement.organizationId, "employer_shortlist.cv_copy_set", { number: item.number, fileId: file.id, previousFileId: item.cvCopyFileId }, tx);
    return { requirementId: shortlist.requirementId, shortlistId: shortlist.id };
  });
}

export async function clearCvCopy(ctx: StaffContext, id: string): Promise<{ requirementId: string; shortlistId: string }> {
  await guard(ctx);
  return db.transaction(async (tx) => {
    const { item, shortlist } = await lockItem(tx, id);
    if (!item.cvCopyFileId) throw invalidStateError("This person has no CV copy.");
    const requirement = await requirementOf(tx, shortlist);
    await tx.update(employerShortlistItems).set({ cvCopyFileId: null }).where(eq(employerShortlistItems.id, item.id));
    await softDeleteFile(item.cvCopyFileId, { actorUserId: ctx.user.id, reason: "Shortlist CV copy removed", tx });
    await auditFor(ctx, shortlist, requirement.organizationId, "employer_shortlist.cv_copy_removed", { number: item.number, fileId: item.cvCopyFileId }, tx);
    return { requirementId: shortlist.requirementId, shortlistId: shortlist.id };
  });
}

/** Remove a person (their answers go with them; the number is not given to anyone else). */
export async function removeItem(ctx: StaffContext, id: string): Promise<{ requirementId: string; shortlistId: string }> {
  await guard(ctx);
  return db.transaction(async (tx) => {
    const { item, shortlist } = await lockItem(tx, id);
    const requirement = await requirementOf(tx, shortlist);
    await tx.delete(employerShortlistItems).where(eq(employerShortlistItems.id, item.id));
    if (item.cvCopyFileId) await softDeleteFile(item.cvCopyFileId, { actorUserId: ctx.user.id, reason: "Person removed from an employer shortlist", tx });
    await auditFor(ctx, shortlist, requirement.organizationId, "employer_shortlist.person_removed", { number: item.number, hadAnswer: item.decision !== null }, tx);
    return { requirementId: shortlist.requirementId, shortlistId: shortlist.id };
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// The link
// ---------------------------------------------------------------------------------------------------------------------

export type IssuedLink = { url: string; expiresAt: string };

/**
 * Share (or share again): a new link version (every older copy stops working), `days` from now, at the chosen detail
 * level. Needs a requirement in delivery, confirmed agreement for everyone, texts without a phone number or email and,
 * for "full", a trusted employer.
 */
export async function shareShortlist(ctx: StaffContext, input: ShareInput, now: Date = new Date()): Promise<IssuedLink & { requirementId: string; again: boolean }> {
  await guard(ctx);
  return db.transaction(async (tx) => {
    const s = await lockShortlist(tx, input.id);
    const requirement = await requirementOf(tx, s);
    const people = await tx
      .select({
        number: employerShortlistItems.number,
        consentAt: employerShortlistItems.consentAt,
        trade: employerShortlistItems.trade,
        experienceSummary: employerShortlistItems.experienceSummary,
        assessmentNote: employerShortlistItems.assessmentNote,
      })
      .from(employerShortlistItems)
      .where(eq(employerShortlistItems.shortlistId, s.id));
    const problems = shareProblems({
      people: people.map((p) => ({ number: p.number, consented: p.consentAt !== null, texts: [p.trade, p.experienceSummary, p.assessmentNote] })),
      requirementStatus: requirement.status,
      shortlistTexts: [s.title, s.messageToEmployer],
    });
    if (problems.length) throw invalidStateError(problems.join(" "));
    if (input.detailLevel === "full") {
      const trust = await requirementTrust(requirement, tx);
      if (!trust.trusted) throw validationError(trustText(trust), { detailLevel: ["Choose Initials and a profile sheet"] });
    }
    await assertCanSendWorkers(requirement.organizationId, { requirementId: requirement.id }, tx);
    const issuedAt = issueInstant(now);
    const version = s.linkVersion + 1;
    const expiresAt = shareExpiry(issuedAt, input.days);
    await tx
      .update(employerShortlists)
      .set({ status: "shared", detailLevel: input.detailLevel, linkVersion: version, linkIssuedAt: issuedAt, expiresAt, sharedAt: issuedAt, sharedByUserId: ctx.user.id, stoppedAt: null, stoppedByUserId: null })
      .where(eq(employerShortlists.id, s.id));
    await auditFor(ctx, s, requirement.organizationId, s.linkVersion > 0 ? "employer_shortlist.shared_again" : "employer_shortlist.shared", { version, days: input.days, detailLevel: input.detailLevel, expiresAt: expiresAt.toISOString(), people: people.length }, tx);
    return { url: shortlistLink(s.id, issuedAt, version).url, expiresAt: expiresAt.toISOString(), requirementId: s.requirementId, again: s.linkVersion > 0 };
  });
}

/** Extend the same link (it keeps working for whoever has it) by `days`, up to its 90-day limit. */
export async function extendShortlist(ctx: StaffContext, input: { id: string; days: number }, now: Date = new Date()): Promise<IssuedLink & { requirementId: string; capped: boolean }> {
  await guard(ctx);
  return db.transaction(async (tx) => {
    const s = await lockShortlist(tx, input.id);
    const requirement = await requirementOf(tx, s);
    const state = linkState(s, requirement.status, now);
    if ((state !== "open" && state !== "expired") || !s.linkIssuedAt) throw invalidStateError("Only a shared link can be extended. Share the shortlist first.");
    if (!DELIVERING_STATUSES.includes(requirement.status)) throw invalidStateError("The requirement is not in delivery, so the link cannot be extended.");
    await assertCanSendWorkers(requirement.organizationId, { requirementId: requirement.id }, tx);
    const next = extendExpiry({ linkIssuedAt: s.linkIssuedAt, expiresAt: s.expiresAt }, input.days, now);
    if (!next.changed) throw invalidStateError("This link already works until its 90-day limit. Use Share again for a new link.");
    await tx.update(employerShortlists).set({ expiresAt: next.expiresAt }).where(eq(employerShortlists.id, s.id));
    await auditFor(ctx, s, requirement.organizationId, "employer_shortlist.extended", { days: input.days, expiresAt: next.expiresAt.toISOString(), capped: next.capped }, tx);
    return { url: shortlistLink(s.id, s.linkIssuedAt, s.linkVersion).url, expiresAt: next.expiresAt.toISOString(), requirementId: s.requirementId, capped: next.capped };
  });
}

/** The shortlist with an open link, a requirement in delivery and the watch guard passed, for Copy link and Email. */
async function openLink(id: string, now: Date) {
  const [s] = await db.select().from(employerShortlists).where(eq(employerShortlists.id, id)).limit(1);
  if (!s) throw notFoundError("This shortlist could not be found.");
  const requirement = await loadShortlistRequirement(s.requirementId);
  const state = linkState(s, requirement.status, now);
  if (state !== "open" || !s.linkIssuedAt || !s.expiresAt) {
    const why = state === "expired" ? "The link has expired. Extend it or share again." : state === "closed" ? "The requirement is closed." : "The shortlist is not shared.";
    throw invalidStateError(why);
  }
  if (!DELIVERING_STATUSES.includes(requirement.status)) throw invalidStateError("The requirement is not in delivery (for example on hold), so the link cannot be copied or emailed now.");
  await assertCanSendWorkers(requirement.organizationId, { requirementId: requirement.id });
  return { s: s as ShortlistRow & { linkIssuedAt: Date; expiresAt: Date }, requirement };
}

/** The current link again (the same URL every time) for Copy link and Send on WhatsApp. */
export async function currentLink(ctx: StaffContext, id: string, now: Date = new Date()): Promise<IssuedLink> {
  await guard(ctx);
  const { s } = await openLink(id, now);
  return { url: shortlistLink(s.id, s.linkIssuedAt, s.linkVersion).url, expiresAt: s.expiresAt.toISOString() };
}

/**
 * Email the link to the requirement's contact (event employer_shortlist.shared; at most 5 a day per shortlist). The
 * email counts the people the employer will see and gives the end date as the page shows it. The address is not
 * written to the audit trail.
 */
export async function emailShortlistLink(ctx: StaffContext, id: string, now: Date = new Date()): Promise<{ requirementId: string; email: string }> {
  await guard(ctx);
  const { s, requirement } = await openLink(id, now);
  if (!requirement.contactEmail) throw invalidStateError("This requirement has no contact email. Copy the link and send it on WhatsApp instead.");
  const [limit, windowSeconds] = RATE_LIMITS.email;
  if (!(await rateLimit(`shortlist-email:${s.id}`, limit, windowSeconds)).allowed) throw new ActionError(`The link was emailed ${limit} times today. Try again tomorrow.`, { code: "rate_limited" });
  const count = (await loadShortlistView(s.id, { now }))?.items.length ?? 0;
  const { path } = shortlistLink(s.id, s.linkIssuedAt, s.linkVersion);
  await db.transaction(async (tx) => {
    await notify(
      {
        event: "employer_shortlist.shared",
        recipients: [{ email: requirement.contactEmail!, name: requirement.contactName || undefined }],
        data: {
          requirementCode: requirement.code,
          requirementTitle: requirement.title,
          candidates: `${count} ${count === 1 ? "candidate" : "candidates"}`,
          expiresOn: formatDate(s.expiresAt, { timeZone: env().DEFAULT_TIMEZONE }),
        },
        link: path,
        channels: ["email"],
        organizationId: requirement.organizationId,
        dedupeKey: `employer-shortlist-shared:${s.id}:v${s.linkVersion}:${now.toISOString().slice(0, 10)}`,
      },
      { tx },
    );
    await auditFor(ctx, s, requirement.organizationId, "employer_shortlist.emailed", { version: s.linkVersion }, tx);
  });
  return { requirementId: s.requirementId, email: requirement.contactEmail };
}

/** Stop the link at once: the version goes up, so every copy (and the PDFs) stop working. Share again for a new link. */
export async function stopShortlist(ctx: StaffContext, id: string): Promise<{ requirementId: string }> {
  await guard(ctx);
  return db.transaction(async (tx) => {
    const s = await lockShortlist(tx, id);
    if (s.status !== "shared") throw invalidStateError(s.status === "stopped" ? "This link is already stopped." : "This shortlist was never shared.");
    const requirement = await requirementOf(tx, s);
    const now = new Date();
    await tx.update(employerShortlists).set({ status: "stopped", linkVersion: s.linkVersion + 1, stoppedAt: now, stoppedByUserId: ctx.user.id }).where(eq(employerShortlists.id, s.id));
    await auditFor(ctx, s, requirement.organizationId, "employer_shortlist.stopped", { version: s.linkVersion + 1 }, tx);
    return { requirementId: s.requirementId };
  });
}

/** Active staff among these users (the answered alert goes to them; null ids and others are left out). */
export async function activeStaffAmong(ids: readonly (string | null)[], tx: DbOrTx = db): Promise<string[]> {
  const list = [...new Set(ids.filter((v): v is string => Boolean(v)))];
  if (!list.length) return [];
  const rows = await tx.select({ id: users.id }).from(users).where(and(inArray(users.id, list), eq(users.isStaff, true), eq(users.status, "active")));
  return rows.map((r) => r.id);
}

/**
 * The employer's PDF for staff to check before and after sharing (requirements.view + recruitment.manage): any person
 * on the shortlist, at the stored level or the one asked for (never above what the trust rule allows). Logged.
 */
export async function staffShortlistPack(
  ctx: StaffContext,
  input: { requirementId: string; shortlistId: string; number: number; level?: EmployerShortlistDetailLevel },
): Promise<ShortlistPack | null> {
  manageOnly(ctx);
  const view = await loadShortlistView(input.shortlistId, { includeUnconsented: true, level: input.level });
  if (!view || view.requirement.id !== input.requirementId) return null;
  const item = view.items.find((i) => i.number === input.number);
  if (!item) return null;
  const pack = await buildShortlistPack({ view, item, level: view.level });
  await logDataAccess({
    actorUserId: ctx.user.id,
    subjectType: item.subject.type,
    subjectId: item.subject.id,
    subjectUserId: item.subject.userId,
    dataCategory: view.level === "full" ? "documents" : "profile",
    accessType: "download",
    reason: `Employer shortlist ${view.shortlist.code} (staff check of the employer's PDF)`,
    metadata: { shortlistId: view.shortlist.id, number: item.number, level: view.level, fileIds: pack.fileIds, pages: pack.pageCount },
  });
  return pack;
}

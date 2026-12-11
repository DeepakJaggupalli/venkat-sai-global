import "server-only";

import { and, asc, count, eq, inArray, lt } from "drizzle-orm";

import { db, type DbOrTx } from "@/db";
import { bookingSlots, interviewScores, interviewScoreSheets, slotBookings } from "@/db/schema";
import type { SlotBookingOutcome } from "@/db/schema/bookings";
import type { InterviewScoreCriterion, InterviewScoreSource } from "@/db/schema/interview-scores";
import { ActionError } from "@/lib/actions";
import { audit } from "@/modules/audit";
import { formatSlotDate } from "@/modules/bookings/rules";
import { setBookingOutcome } from "@/modules/bookings/service";
import { activeStaffAmong } from "@/modules/employer-shortlists/service";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { notify, notifyStaff } from "@/modules/notifications";
import { setCvSubmissionStatus } from "@/modules/operations/cv-submissions";
import { conflictError, forbiddenError, invalidStateError, notFoundError, validationError, withConstraintMessages } from "@/modules/organizations/errors";
import { getSetting } from "@/modules/settings";
import { featureOff } from "@/modules/settings/feature-gate";

import { ALERT_BUCKET_MINUTES, CV_MOVE_FROM, DECISION_LABELS, SCORES_FEATURES, SCORES_PERMISSION, scoresAdminPath } from "./constants";
import { linkDaysAfter, linkedCvFor } from "./queries";
import {
  candidateLabel,
  canScoreToday,
  clampKeepMonths,
  criteriaLocked,
  criteriaProblems,
  issueInstant,
  linkExpiry,
  newRows,
  retentionCutoff,
  shareExpiry,
  summariseSheet,
  validateScores,
  type SheetSummary,
} from "./rules";
import type { ApplyDecisionInput, ScoreFormInput } from "./schemas";
import { sheetLink } from "./tokens";
import { loadRequirementRef, loadSheetSlot, loadSheetView, type SheetSlot, type SheetView } from "./view";

/**
 * Score-sheet writes. Staff functions re-check recruitment.assessments and both switches, load the day and the sheet by
 * id (locked), and write audit rows without names, scores, notes or tokens. Scores from every source (the employer's
 * link, the Employer Portal, staff typing in a paper sheet) go through scoreSheetPerson: the sheet is locked, the view
 * rebuilt inside the transaction, the person must be one the employer sees, scoring opens on the interview date, and a
 * save over someone else's newer save is refused. Applying a decision is always a staff click and calls the bookings
 * service (and, if asked, the CV pipeline) unchanged.
 */

type SheetRow = typeof interviewScoreSheets.$inferSelect;

async function guard(ctx: StaffContext): Promise<void> {
  if (!staffCan(ctx, SCORES_PERMISSION)) throw forbiddenError();
  if (await featureOff(...SCORES_FEATURES)) throw new ActionError("Interview score sheets are switched off at the moment (Settings, Modules).", { code: "feature_off" });
}

async function interviewDay(slotId: string, tx: DbOrTx): Promise<SheetSlot> {
  const slot = await loadSheetSlot(slotId, tx);
  if (!slot || slot.kind !== "interview") throw notFoundError("This interview day could not be found.");
  return slot;
}

async function lockSheet(tx: DbOrTx, by: { id: string } | { slotId: string }): Promise<SheetRow | null> {
  const [row] = await tx
    .select()
    .from(interviewScoreSheets)
    .where("id" in by ? eq(interviewScoreSheets.id, by.id) : eq(interviewScoreSheets.slotId, by.slotId))
    .for("no key update")
    .limit(1);
  return row ?? null;
}

async function auditSheet(actorUserId: string | null, sheet: Pick<SheetRow, "id" | "slotId">, slot: SheetSlot, action: string, metadata: Record<string, unknown>, tx: DbOrTx): Promise<void> {
  const requirement = await loadRequirementRef(slot.requirementId, tx);
  await audit({
    action,
    entityType: "interview_score_sheet",
    entityId: sheet.id,
    organizationId: requirement?.organizationId ?? null,
    actorUserId,
    ...(actorUserId ? {} : { actorType: "anonymous" as const }),
    metadata: { slotId: slot.id, slotCode: slot.code, ...metadata },
    tx,
  });
}

/** Friendly errors for the CHECK and unique constraints (zod and the rules catch these first). */
const constraintErrors = (): Record<string, ActionError> => ({
  interview_score_sheets_slot_uq: conflictError("Someone else set up this score sheet at the same time. Reload the page."),
  interview_score_sheets_criteria_chk: validationError("Choose 1 to 8 things to score."),
  interview_scores_scores_chk: validationError("Choose a score from 1 to 5 for each criterion."),
  interview_scores_note_chk: validationError("The note is too long.", { note: ["Use up to 500 characters"] }),
  interview_scores_interviewer_chk: validationError("Check the interviewer's name.", { interviewerName: ["Use up to 120 characters"] }),
});

// ---------------------------------------------------------------------------------------------------------------------
// Rows
// ---------------------------------------------------------------------------------------------------------------------

/**
 * Give every individual, not cancelled booking of the day without a row its "Candidate N" row (numbers after the
 * highest ever given). Runs under the sheet's row lock; idempotent. Returns how many rows were added.
 */
export async function syncRows(sheetId: string, tx: DbOrTx): Promise<number> {
  const sheet = await lockSheet(tx, { id: sheetId });
  if (!sheet) return 0;
  const [bookings, existing] = await Promise.all([
    tx
      .select({ id: slotBookings.id, status: slotBookings.status, organizationName: slotBookings.organizationName, seats: slotBookings.seats })
      .from(slotBookings)
      .where(eq(slotBookings.slotId, sheet.slotId))
      .orderBy(asc(slotBookings.createdAt), asc(slotBookings.id)),
    tx.select({ bookingId: interviewScores.slotBookingId }).from(interviewScores).where(eq(interviewScores.sheetId, sheet.id)),
  ]);
  const add = newRows(bookings, new Set(existing.map((e) => e.bookingId)), sheet.lastNumber);
  if (!add.length) return 0;
  await tx
    .insert(interviewScores)
    .values(add.map((a) => ({ sheetId: sheet.id, slotBookingId: a.bookingId, number: a.number })))
    .onConflictDoNothing();
  await tx.update(interviewScoreSheets).set({ lastNumber: add[add.length - 1]!.number }).where(eq(interviewScoreSheets.id, sheet.id));
  return add.length;
}

/**
 * The employer's pages (link and portal) while the link works: add rows for people booked or added at the desk since
 * the sheet was last opened. Idempotent; never for a cancelled day. Returns how many rows were added.
 */
export async function syncSheetRows(sheetId: string): Promise<number> {
  return db.transaction(async (tx) => {
    const [row] = await tx
      .select({ status: bookingSlots.status })
      .from(interviewScoreSheets)
      .innerJoin(bookingSlots, eq(bookingSlots.id, interviewScoreSheets.slotId))
      .where(eq(interviewScoreSheets.id, sheetId))
      .limit(1);
    return row && row.status !== "cancelled" ? syncRows(sheetId, tx) : 0;
  });
}

/** Staff pages: add rows for people booked or added at the desk since the sheet was last opened (how many). */
export async function ensureRows(ctx: StaffContext, slotId: string): Promise<number> {
  await guard(ctx);
  return db.transaction(async (tx) => {
    const slot = await loadSheetSlot(slotId, tx);
    if (!slot || slot.status === "cancelled") return 0;
    const [sheet] = await tx.select({ id: interviewScoreSheets.id }).from(interviewScoreSheets).where(eq(interviewScoreSheets.slotId, slotId)).limit(1);
    return sheet ? syncRows(sheet.id, tx) : 0;
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// The sheet and its link
// ---------------------------------------------------------------------------------------------------------------------

/** Set up the sheet of an interview day (or change its criteria while nobody has a score yet). */
export async function saveCriteria(ctx: StaffContext, input: { slotId: string; criteria: InterviewScoreCriterion[] }): Promise<{ sheetId: string; created: boolean }> {
  await guard(ctx);
  const problems = criteriaProblems(input.criteria);
  if (problems.length) throw validationError(problems.join(" "), { criteria: problems });
  const criteria = input.criteria.map((c) => ({ key: c.key, label: c.label.trim() }));
  return withConstraintMessages(
    () =>
      db.transaction(async (tx) => {
        const slot = await interviewDay(input.slotId, tx);
        if (slot.status === "cancelled") throw invalidStateError("This interview day was cancelled, so its score sheet cannot change.");
        const existing = await lockSheet(tx, { slotId: slot.id });
        if (existing) {
          const rows = await tx.select({ scores: interviewScores.scores, decision: interviewScores.decision }).from(interviewScores).where(eq(interviewScores.sheetId, existing.id));
          if (criteriaLocked(rows)) throw invalidStateError("Scores were already saved on this sheet, so its criteria cannot change. Results stay comparable that way.");
          await tx.update(interviewScoreSheets).set({ criteria }).where(eq(interviewScoreSheets.id, existing.id));
          await auditSheet(ctx.user.id, existing, slot, "interview_score_sheet.criteria_saved", { criteria: criteria.length, created: false }, tx);
          return { sheetId: existing.id, created: false };
        }
        const [row] = await tx.insert(interviewScoreSheets).values({ slotId: slot.id, criteria, createdByUserId: ctx.user.id }).returning({ id: interviewScoreSheets.id, slotId: interviewScoreSheets.slotId });
        await syncRows(row!.id, tx);
        await auditSheet(ctx.user.id, row!, slot, "interview_score_sheet.criteria_saved", { criteria: criteria.length, created: true }, tx);
        return { sheetId: row!.id, created: true };
      }),
    constraintErrors(),
  );
}

export type IssuedLink = { url: string; expiresAt: string };

/**
 * Share (or share again): a new link version (every older copy stops working) that works until the end of the
 * interview date plus interview_scores.link_days_after (venue time), never more than 30 days after it was issued.
 */
export async function shareSheet(ctx: StaffContext, slotId: string, now: Date = new Date()): Promise<IssuedLink & { sheetId: string; again: boolean }> {
  await guard(ctx);
  const daysAfter = await linkDaysAfter();
  return db.transaction(async (tx) => {
    const slot = await interviewDay(slotId, tx);
    if (slot.status === "cancelled") throw invalidStateError("This interview day was cancelled, so its score sheet cannot be shared.");
    if (linkExpiry(slot.date, daysAfter).getTime() <= now.getTime()) {
      throw invalidStateError(`A link for this day would not work: links stop ${daysAfter === 0 ? "at the end of the interview day" : `${daysAfter} ${daysAfter === 1 ? "day" : "days"} after it`} (Settings). Type in the paper sheets instead.`);
    }
    const sheet = await lockSheet(tx, { slotId: slot.id });
    if (!sheet) throw invalidStateError("Set up the score sheet first: choose what the employer scores.");
    const issuedAt = issueInstant(now);
    const version = sheet.linkVersion + 1;
    const expiresAt = shareExpiry(issuedAt, slot.date, daysAfter);
    await tx
      .update(interviewScoreSheets)
      .set({ status: "shared", linkVersion: version, linkIssuedAt: issuedAt, expiresAt, sharedAt: issuedAt, sharedByUserId: ctx.user.id, stoppedAt: null, stoppedByUserId: null })
      .where(eq(interviewScoreSheets.id, sheet.id));
    const added = await syncRows(sheet.id, tx);
    const again = sheet.linkVersion > 0;
    await auditSheet(ctx.user.id, sheet, slot, again ? "interview_score_sheet.shared_again" : "interview_score_sheet.shared", { version, expiresAt: expiresAt.toISOString(), rowsAdded: added }, tx);
    return { url: sheetLink(sheet.id, issuedAt, version).url, expiresAt: expiresAt.toISOString(), sheetId: sheet.id, again };
  });
}

/** Stop the link at once: the version goes up, so every copy stops working. Share again for a new link. */
export async function stopSheet(ctx: StaffContext, sheetId: string): Promise<{ slotId: string }> {
  await guard(ctx);
  return db.transaction(async (tx) => {
    const sheet = await lockSheet(tx, { id: sheetId });
    if (!sheet) throw notFoundError("This score sheet could not be found.");
    if (sheet.status !== "shared") throw invalidStateError(sheet.status === "stopped" ? "This link is already stopped." : "This score sheet was never shared.");
    const slot = await interviewDay(sheet.slotId, tx);
    await tx
      .update(interviewScoreSheets)
      .set({ status: "stopped", linkVersion: sheet.linkVersion + 1, stoppedAt: new Date(), stoppedByUserId: ctx.user.id })
      .where(eq(interviewScoreSheets.id, sheet.id));
    await auditSheet(ctx.user.id, sheet, slot, "interview_score_sheet.stopped", { version: sheet.linkVersion + 1 }, tx);
    return { slotId: sheet.slotId };
  });
}

/** The current link again (the same URL every time) for Copy link and WhatsApp, while it works. */
export async function currentLink(ctx: StaffContext, sheetId: string, now: Date = new Date()): Promise<IssuedLink> {
  await guard(ctx);
  const view = await loadSheetView({ sheetId }, { now });
  if (!view || view.slot.kind !== "interview") throw notFoundError("This score sheet could not be found.");
  const { sheet } = view;
  if (view.state !== "live" || !sheet.linkIssuedAt || !sheet.expiresAt) {
    throw invalidStateError(view.state === "expired" ? "The link has expired. Share again for a new link." : view.state === "cancelled" ? "This interview day was cancelled." : "The score sheet is not shared.");
  }
  return { url: sheetLink(sheet.id, sheet.linkIssuedAt, sheet.linkVersion).url, expiresAt: sheet.expiresAt.toISOString() };
}

// ---------------------------------------------------------------------------------------------------------------------
// Scores
// ---------------------------------------------------------------------------------------------------------------------

export type ScoreWriter = {
  source: InterviewScoreSource;
  /** The portal member or staff member (null for the link). */
  userId: string | null;
  /** Used when the form leaves the interviewer's name empty. */
  fallbackName: string | null;
  /** Checked on the view rebuilt under the sheet's lock (link state, version, organisation); throws to refuse. */
  check: (view: SheetView, tx: DbOrTx) => void | Promise<void>;
};

export type SavedScore = { slotId: string; number: number; nextNumber: number | null; scoredAt: Date; summary: SheetSummary; view: SheetView };

/** The employer-visible people of a view, with one person's new values (for the alert's counts). */
function summaryAfter(view: SheetView, personId: string, decision: SlotBookingOutcome | null, scoredAt: Date): SheetSummary {
  return summariseSheet(view.people.filter((p) => p.hidden === null).map((p) => (p.id === personId ? { scoredAt, decision } : p)));
}

/**
 * Save one person's scores, decision, note and interviewer name. The person must be on the sheet and visible to the
 * employer; scoring opens on the interview date; `expectedScoredAt` must still be the person's last save (two
 * interviewers on one person get a clear message instead of overwriting each other).
 */
export type ScoreValues = Pick<ScoreFormInput, "number" | "scores" | "decision" | "note" | "interviewerName" | "expectedScoredAt">;

export async function scoreSheetPerson(sheetId: string, input: ScoreValues, writer: ScoreWriter, now: Date = new Date()): Promise<SavedScore> {
  return withConstraintMessages(
    () =>
      db.transaction(async (tx) => {
        if (!(await lockSheet(tx, { id: sheetId }))) throw notFoundError("This score sheet could not be found.");
        const view = await loadSheetView({ sheetId }, { now, tx });
        if (!view || view.slot.kind !== "interview") throw notFoundError("This score sheet could not be found.");
        await writer.check(view, tx);
        const visible = view.people.filter((p) => p.hidden === null);
        const person = visible.find((p) => p.number === input.number);
        if (!person) throw notFoundError(`${candidateLabel(input.number)} is not on this sheet any more. Reload the page.`);
        if (!canScoreToday(view.slot.date, now)) throw invalidStateError(`Scoring opens on the interview day, ${formatSlotDate(view.slot.date)}.`);
        const decision = input.decision ?? null;
        const checked = validateScores(view.criteria, input.scores, decision);
        if (!checked.ok) throw validationError("Please check the scores.", checked.fieldErrors);
        if ((person.scoredAt?.toISOString() ?? undefined) !== input.expectedScoredAt) {
          throw conflictError("This sheet was saved by someone else a moment ago. Reload the page to see their scores, then save again.");
        }
        await tx
          .update(interviewScores)
          .set({
            scores: checked.scores,
            decision,
            note: input.note?.trim() || null,
            interviewerName: input.interviewerName?.trim() || writer.fallbackName?.trim().slice(0, 120) || null,
            source: writer.source,
            scoredAt: now,
            scoredByUserId: writer.userId,
          })
          .where(and(eq(interviewScores.id, person.id), eq(interviewScores.sheetId, view.sheet.id)));
        await tx.update(interviewScoreSheets).set({ lastScoredAt: now }).where(eq(interviewScoreSheets.id, view.sheet.id));
        await auditSheet(
          writer.userId,
          view.sheet,
          view.slot,
          "interview_score.saved",
          { number: person.number, source: writer.source, criteriaScored: Object.keys(checked.scores).length, withDecision: decision !== null },
          tx,
        );
        const summary = summaryAfter(view, person.id, decision, now);
        if (writer.source !== "staff") await alertStaff(view, summary, now, tx);
        const nextNumber = visible.find((p) => p.number > person.number)?.number ?? null;
        return { slotId: view.slot.id, number: person.number, nextNumber, scoredAt: now, summary, view };
      }),
    constraintErrors(),
  );
}

/**
 * interview_scores.submitted to the requirement's owner, the day's creator and the sharer (active staff only; else
 * everyone with recruitment.assessments). Counts only, never names, scores or notes; one per sheet per 10 minutes.
 */
async function alertStaff(view: SheetView, summary: SheetSummary, now: Date, tx: DbOrTx): Promise<void> {
  const requirement = await loadRequirementRef(view.slot.requirementId, tx);
  const recipients = await activeStaffAmong([requirement?.assignedToUserId ?? null, view.slot.createdByUserId, view.sheet.sharedByUserId], tx);
  const alert = {
    event: "interview_scores.submitted" as const,
    data: {
      slotCode: view.slot.code,
      slotTitle: view.slot.title,
      date: formatSlotDate(view.slot.date),
      employerName: view.slot.employerName ?? undefined,
      requirementCode: requirement?.code,
      scored: summary.scored,
      selected: summary.selected,
      hold: summary.hold,
      notSelected: summary.notSelected,
      notScored: summary.notScored,
    },
    link: scoresAdminPath(view.slot.id),
    dedupeKey: `interview-scores-submitted:${view.sheet.id}:${Math.floor(now.getTime() / (ALERT_BUCKET_MINUTES * 60_000))}`,
  };
  if (recipients.length) await notify({ ...alert, recipients: recipients.map((userId) => ({ userId })) }, { tx });
  else await notifyStaff({ ...alert, permission: SCORES_PERMISSION }, { tx });
}

/** Staff typing in a paper sheet (also before or without a shared link; never for a cancelled day). */
export async function saveStaffScore(ctx: StaffContext, input: ScoreFormInput, now: Date = new Date()): Promise<SavedScore> {
  await guard(ctx);
  return scoreSheetPerson(
    input.sheetId,
    input,
    {
      source: "staff",
      userId: ctx.user.id,
      fallbackName: null,
      check: (view) => {
        if (view.slot.status === "cancelled") throw invalidStateError("This interview day was cancelled.");
      },
    },
    now,
  );
}

// ---------------------------------------------------------------------------------------------------------------------
// Apply a decision
// ---------------------------------------------------------------------------------------------------------------------

export type CvMoveResult = { code: string; moved: boolean; reason: string | null } | null;

/** The linked CV (same name, not a minor) moved to Selected when its stage allows it. Never throws for expected cases. */
async function moveLinkedCv(ctx: StaffContext, booking: { id: string; slotId: string; name: string; organizationName: string | null }): Promise<CvMoveResult> {
  if (!staffCan(ctx, ["candidates.view", "candidates.manage"])) return null;
  const cv = await linkedCvFor(ctx, booking);
  if (!cv) return null;
  if (cv.status === "selected") return { code: cv.code, moved: false, reason: "It is already at Selected." };
  if (!CV_MOVE_FROM.includes(cv.status)) return { code: cv.code, moved: false, reason: "It is already past the selection stage." };
  try {
    await setCvSubmissionStatus(ctx, { id: cv.id, status: "selected" });
    return { code: cv.code, moved: true, reason: null };
  } catch (error) {
    if (error instanceof ActionError) return { code: cv.code, moved: false, reason: error.message };
    throw error;
  }
}

/**
 * Apply the employer's decision to the booking's result (setBookingOutcome, which also marks the person as come) and,
 * for Selected with `moveCv`, move the CV under the booking's name to Selected (needs candidates.manage). `decision` is
 * the one staff saw and confirmed: it is refused when the employer has changed it since, and it is what gets applied and
 * recorded, so an employer change that lands while this runs shows as "changed" instead of being applied unseen.
 */
export async function applyDecision(ctx: StaffContext, input: ApplyDecisionInput): Promise<{ slotId: string; decision: SlotBookingOutcome; cv: CvMoveResult }> {
  await guard(ctx);
  const [row] = await db
    .select({
      id: interviewScores.id,
      sheetId: interviewScores.sheetId,
      number: interviewScores.number,
      decision: interviewScores.decision,
      bookingId: slotBookings.id,
      slotId: slotBookings.slotId,
      name: slotBookings.name,
      organizationName: slotBookings.organizationName,
      outcome: slotBookings.outcome,
    })
    .from(interviewScores)
    .innerJoin(slotBookings, eq(slotBookings.id, interviewScores.slotBookingId))
    .where(eq(interviewScores.id, input.scoreId))
    .limit(1);
  if (!row) throw notFoundError("This person is no longer on the score sheet. Reload the page.");
  if (!row.decision) throw invalidStateError("There is no employer decision to apply for this person now. Reload the page to see the sheet as it is.");
  if (row.decision !== input.decision) {
    throw conflictError(`The employer changed this decision to ${DECISION_LABELS[row.decision]} a moment ago. Check it, then apply again.`);
  }
  const { decision } = input;
  await setBookingOutcome(ctx, { id: row.bookingId, outcome: decision });
  const cv = input.moveCv && decision === "selected" ? await moveLinkedCv(ctx, { id: row.bookingId, slotId: row.slotId, name: row.name, organizationName: row.organizationName }) : null;
  await db.transaction(async (tx) => {
    await tx.update(interviewScores).set({ appliedDecision: decision, appliedAt: new Date(), appliedByUserId: ctx.user.id }).where(eq(interviewScores.id, row.id));
    const slot = await interviewDay(row.slotId, tx);
    await auditSheet(ctx.user.id, { id: row.sheetId, slotId: row.slotId }, slot, "interview_score.applied", { number: row.number, from: row.outcome, to: decision, moveCv: input.moveCv, cvMoved: cv?.moved ?? false }, tx);
  });
  return { slotId: row.slotId, decision, cv };
}

// ---------------------------------------------------------------------------------------------------------------------
// Retention
// ---------------------------------------------------------------------------------------------------------------------

const DELETE_BATCH = 200;

/**
 * Delete the sheets (and with them every score, note and interviewer name) of interview days older than
 * interview_scores.keep_months. The applied result stays on the booking. Runs while the switch is off too.
 */
export async function deleteOldScores(now: Date = new Date()): Promise<{ sheets: number; rows: number; cutoff: string }> {
  const cutoff = retentionCutoff(clampKeepMonths(await getSetting("interview_scores.keep_months")), now);
  let sheets = 0;
  let rows = 0;
  for (;;) {
    const batch = await db
      .select({ id: interviewScoreSheets.id })
      .from(interviewScoreSheets)
      .innerJoin(bookingSlots, eq(bookingSlots.id, interviewScoreSheets.slotId))
      .where(lt(bookingSlots.date, cutoff))
      .limit(DELETE_BATCH);
    if (!batch.length) break;
    const ids = batch.map((b) => b.id);
    const [counted] = await db.select({ value: count() }).from(interviewScores).where(inArray(interviewScores.sheetId, ids));
    await db.delete(interviewScoreSheets).where(inArray(interviewScoreSheets.id, ids));
    sheets += ids.length;
    rows += counted?.value ?? 0;
    if (batch.length < DELETE_BATCH) break;
  }
  if (sheets) await audit({ action: "interview_score_sheet.retention_deleted", entityType: "interview_score_sheet", actorType: "system", metadata: { sheets, rows, cutoff } });
  return { sheets, rows, cutoff };
}


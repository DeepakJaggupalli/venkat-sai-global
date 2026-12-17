import "server-only";

import { eq } from "drizzle-orm";

import type { PlatformPermission } from "@/config/permissions";
import { db } from "@/db";
import { cvSubmissions, cvTravelSteps } from "@/db/schema";
import { ActionError } from "@/lib/actions";
import { encryptField, tryDecryptField } from "@/lib/crypto";
import { audit, logDataAccess } from "@/modules/audit";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { setCvSubmissionStatus } from "@/modules/operations/cv-submissions";

import { currentStepOf, isTrackedCvStatus, suggestedCvMove, TRAVEL_STEP_DEFAULTS, TRAVEL_STEPS_PERMISSION, type SuggestedCvStatus } from "./rules";
import type { SaveTravelStepsInput } from "./schemas";

/**
 * Medical and visa tracker writes. Every function re-checks the staff permission. Saves are audited as
 * `travel_steps.updated` with the changed field NAMES only (never values, never the visa number); a visa number
 * reveal is logged with logDataAccess. The CV stage is never changed here except through the staff "Move CV to …"
 * button, which goes through setCvSubmissionStatus (candidates.manage, stage history, audit).
 */

function assertCan(ctx: StaffContext, permission: PlatformPermission): void {
  if (!staffCan(ctx, permission)) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
}

/** Fields compared to find what a save changed (the visa number is compared separately, never by value in the log). */
const TRACKED_FIELDS = [
  "medicalStatus",
  "medicalCentre",
  "medicalAppointmentOn",
  "medicalResultOn",
  "visaStatus",
  "visaAppliedOn",
  "visaDecidedOn",
  "stampingStatus",
  "stampingSubmittedOn",
  "stampedOn",
  "emigrationStatus",
  "emigrationReference",
  "emigrationClearedOn",
  "ticketStatus",
  "travelOn",
  "flightDetails",
  "notes",
] as const satisfies readonly (keyof SaveTravelStepsInput & keyof typeof cvTravelSteps.$inferSelect)[];

type TrackedValues = Pick<SaveTravelStepsInput, (typeof TRACKED_FIELDS)[number]>;

const EMPTY_ROW: TrackedValues = {
  ...TRAVEL_STEP_DEFAULTS,
  medicalCentre: null,
  medicalAppointmentOn: null,
  medicalResultOn: null,
  visaAppliedOn: null,
  visaDecidedOn: null,
  stampingSubmittedOn: null,
  stampedOn: null,
  emigrationReference: null,
  emigrationClearedOn: null,
  travelOn: null,
  flightDetails: null,
  notes: null,
};

/**
 * Save every step of a CV (one row per CV, made on the first save). The current step and its start time are worked
 * out here; an unfit medical or a rejected visa only shows as Blocked. Allowed from Selected to Departed.
 */
export async function saveTravelSteps(ctx: StaffContext, input: SaveTravelStepsInput): Promise<{ changed: boolean }> {
  assertCan(ctx, TRAVEL_STEPS_PERMISSION);
  return db.transaction(async (tx) => {
    const [cv] = await tx.select({ id: cvSubmissions.id, code: cvSubmissions.code, status: cvSubmissions.status }).from(cvSubmissions).where(eq(cvSubmissions.id, input.cvSubmissionId)).for("update").limit(1);
    if (!cv) throw new ActionError("This CV could not be found.", { code: "not_found" });
    if (!isTrackedCvStatus(cv.status)) throw new ActionError("Move the CV to Selected first. Medical and visa steps start after selection.", { code: "invalid_state" });
    const [existing] = await tx.select().from(cvTravelSteps).where(eq(cvTravelSteps.cvSubmissionId, cv.id)).limit(1);
    const before: TrackedValues = existing ?? EMPTY_ROW;

    const next: TrackedValues = Object.fromEntries(TRACKED_FIELDS.map((key) => [key, input[key]])) as TrackedValues;
    const changed: string[] = TRACKED_FIELDS.filter((key) => (before[key] ?? null) !== (next[key] ?? null));
    const visa: { visaNumberEncrypted?: string | null; visaNumberLast4?: string | null } = {};
    if (input.removeVisaNumber && existing?.visaNumberEncrypted) {
      visa.visaNumberEncrypted = null;
      visa.visaNumberLast4 = null;
      changed.push("visaNumber");
    } else if (input.visaNumber && tryDecryptField(existing?.visaNumberEncrypted) !== input.visaNumber) {
      visa.visaNumberEncrypted = encryptField(input.visaNumber);
      visa.visaNumberLast4 = input.visaNumber.slice(-4);
      changed.push("visaNumber");
    }
    if (existing && !changed.length) return { changed: false };

    const now = new Date();
    const step = currentStepOf(next);
    const stepMoved = !existing || existing.currentStep !== step;
    const values = { ...next, ...visa, currentStep: step, updatedByUserId: ctx.user.id, updatedAt: now, ...(stepMoved ? { stepChangedAt: now } : {}) };
    if (existing) await tx.update(cvTravelSteps).set(values).where(eq(cvTravelSteps.id, existing.id));
    else await tx.insert(cvTravelSteps).values({ cvSubmissionId: cv.id, ...values, stepChangedAt: now });

    await audit({
      action: "travel_steps.updated",
      entityType: "cv_submission",
      entityId: cv.id,
      actorUserId: ctx.user.id,
      actorType: "staff",
      metadata: { code: cv.code, fields: changed, created: !existing, stepMoved },
      tx,
    });
    return { changed: true };
  });
}

/**
 * The "Move CV to …" button: only the move the tracker suggests right now (a stale page gets a friendly error), made
 * through setCvSubmissionStatus so the stage history, the employer-watch guard and the audit stay as for any move.
 */
export async function moveCvForStep(ctx: StaffContext, input: { cvSubmissionId: string; status: SuggestedCvStatus }): Promise<void> {
  assertCan(ctx, "candidates.manage");
  const [row] = await db
    .select({ status: cvSubmissions.status, medicalStatus: cvTravelSteps.medicalStatus, visaStatus: cvTravelSteps.visaStatus, stampingStatus: cvTravelSteps.stampingStatus, emigrationStatus: cvTravelSteps.emigrationStatus, ticketStatus: cvTravelSteps.ticketStatus })
    .from(cvSubmissions)
    .innerJoin(cvTravelSteps, eq(cvTravelSteps.cvSubmissionId, cvSubmissions.id))
    .where(eq(cvSubmissions.id, input.cvSubmissionId))
    .limit(1);
  if (!row || suggestedCvMove(row.status, row) !== input.status) throw new ActionError("The CV or its steps changed since the page was opened. Reload the page and try again.", { code: "stale" });
  await setCvSubmissionStatus(ctx, { id: input.cvSubmissionId, status: input.status });
}

/** The full visa number of a CV (candidates.view_documents), logged as a reveal. */
export async function revealVisaNumber(ctx: StaffContext, cvSubmissionId: string): Promise<string> {
  assertCan(ctx, "candidates.view_documents");
  const [row] = await db.select({ encrypted: cvTravelSteps.visaNumberEncrypted }).from(cvTravelSteps).where(eq(cvTravelSteps.cvSubmissionId, cvSubmissionId)).limit(1);
  const value = tryDecryptField(row?.encrypted);
  if (!value) throw new ActionError("No visa number is saved for this CV.", { code: "not_found" });
  await logDataAccess({
    actorUserId: ctx.user.id,
    subjectType: "cv_submission",
    subjectId: cvSubmissionId,
    dataCategory: "identity",
    accessType: "reveal",
    reason: "Visa number shown on the medical and visa card",
  });
  return value;
}

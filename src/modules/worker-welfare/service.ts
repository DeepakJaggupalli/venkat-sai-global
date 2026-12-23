import "server-only";

import { desc, eq, inArray, sql } from "drizzle-orm";

import type { PlatformPermission } from "@/config/permissions";
import { db, type DbOrTx } from "@/db";
import { candidateProfiles, countries, cvSubmissions, emergencyCases, emergencyCaseUpdates, helpRequests, mobilisationRecords, placements, workerWelfare } from "@/db/schema";
import type { EmergencyChecklistState, EmergencyUpdateKind } from "@/db/schema/worker-welfare";
import { ActionError } from "@/lib/actions";
import { nextCode } from "@/lib/codes";
import { audit } from "@/modules/audit";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { notifyStaff } from "@/modules/notifications";
import { assertAssignableStaff } from "@/modules/operations/internal";

import { checklistStep } from "./checklists";
import { EMERGENCY_KIND_LABELS } from "./labels";
import { EMERGENCIES_PATH, EMERGENCY_PERMISSION, isWelfareCvStatus, WELFARE_PERMISSION } from "./rules";
import type { EditCaseInput, OpenCaseInput, SaveCvWelfareInput, SaveMobilisationWelfareInput } from "./schemas";

/**
 * Worker insurance, PDOT and emergency cases: writes. Every function re-checks the staff permission. Welfare saves are
 * audited with the changed field NAMES only (never the policy number); case changes are audited with the code and
 * kind only and each one adds a row to the case timeline. Staff alerts (emergency.case_alert) carry the case code and
 * kind label only, never health, legal or death details.
 */

function assertCan(ctx: StaffContext, permission: PlatformPermission): void {
  if (!staffCan(ctx, permission)) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
}

// ---------------------------------------------------------------------------------------------------------------------
// Insurance and PDOT
// ---------------------------------------------------------------------------------------------------------------------

const POLICY_FIELDS = ["insuranceScheme", "policyNumber", "insurerName", "insurerHelpline", "policyStartsOn", "policyEndsOn", "notes"] as const;
const PDOT_FIELDS = ["pdotStatus", "pdotOn", "pdotCentre"] as const;

type WelfareRow = typeof workerWelfare.$inferSelect;
type WelfareValues = Partial<Pick<WelfareRow, (typeof POLICY_FIELDS)[number] | (typeof PDOT_FIELDS)[number]>>;

/** Upsert the one row of a CV or mobilisation; returns the changed field names (empty when nothing changed). */
async function upsertWelfare(
  ctx: StaffContext,
  tx: DbOrTx,
  subject: { cvSubmissionId: string } | { mobilisationId: string },
  values: WelfareValues,
  fields: readonly (keyof WelfareValues)[],
): Promise<{ changed: string[]; created: boolean }> {
  const where = "cvSubmissionId" in subject ? eq(workerWelfare.cvSubmissionId, subject.cvSubmissionId) : eq(workerWelfare.mobilisationId, subject.mobilisationId);
  const [existing] = await tx.select().from(workerWelfare).where(where).for("update").limit(1);
  const changed = fields.filter((key) => (existing?.[key] ?? null) !== (values[key] ?? null));
  if (!changed.length) return { changed: [], created: false };
  const next: WelfareValues = Object.fromEntries(fields.map((key) => [key, values[key] ?? null]));
  if (existing) await tx.update(workerWelfare).set({ ...next, updatedByUserId: ctx.user.id }).where(eq(workerWelfare.id, existing.id));
  else await tx.insert(workerWelfare).values({ ...subject, ...next, updatedByUserId: ctx.user.id });
  return { changed, created: !existing };
}

/** The CV card (recruitment.mobilisation and candidates.manage): Selected to Departed, or a CV that already has a row. */
export async function saveCvWelfare(ctx: StaffContext, input: SaveCvWelfareInput): Promise<{ changed: boolean }> {
  assertCan(ctx, WELFARE_PERMISSION);
  assertCan(ctx, "candidates.manage");
  return db.transaction(async (tx) => {
    const [cv] = await tx.select({ id: cvSubmissions.id, code: cvSubmissions.code, status: cvSubmissions.status }).from(cvSubmissions).where(eq(cvSubmissions.id, input.cvSubmissionId)).limit(1);
    if (!cv) throw new ActionError("This CV could not be found.", { code: "not_found" });
    const [row] = await tx.select({ id: workerWelfare.id }).from(workerWelfare).where(eq(workerWelfare.cvSubmissionId, cv.id)).limit(1);
    if (!row && !isWelfareCvStatus(cv.status)) throw new ActionError("Move the CV to Selected first. Insurance and PDOT are recorded after selection.", { code: "invalid_state" });
    const { changed, created } = await upsertWelfare(ctx, tx, { cvSubmissionId: cv.id }, input, [...POLICY_FIELDS, ...PDOT_FIELDS]);
    if (!changed.length) return { changed: false };
    await audit({ action: "worker_welfare.updated", entityType: "cv_submission", entityId: cv.id, actorUserId: ctx.user.id, actorType: "staff", metadata: { code: cv.code, fields: changed, created }, tx });
    return { changed: true };
  });
}

/** The mobilisation card (recruitment.mobilisation): the policy only (PDOT stays on the mobilisation record). */
export async function saveMobilisationWelfare(ctx: StaffContext, input: SaveMobilisationWelfareInput): Promise<{ changed: boolean }> {
  assertCan(ctx, WELFARE_PERMISSION);
  return db.transaction(async (tx) => {
    const [m] = await tx.select({ id: mobilisationRecords.id, code: mobilisationRecords.code }).from(mobilisationRecords).where(eq(mobilisationRecords.id, input.mobilisationId)).limit(1);
    if (!m) throw new ActionError("This mobilisation record could not be found.", { code: "not_found" });
    const { changed, created } = await upsertWelfare(ctx, tx, { mobilisationId: m.id }, input, POLICY_FIELDS);
    if (!changed.length) return { changed: false };
    await audit({ action: "worker_welfare.updated", entityType: "mobilisation", entityId: m.id, actorUserId: ctx.user.id, actorType: "staff", metadata: { code: m.code, fields: changed, created }, tx });
    return { changed: true };
  });
}

// ---------------------------------------------------------------------------------------------------------------------
// Emergency cases
// ---------------------------------------------------------------------------------------------------------------------

type CaseRow = typeof emergencyCases.$inferSelect;

export function emergencyCasePath(id: string): string {
  return `${EMERGENCIES_PATH}/${id}`;
}

async function addUpdate(tx: DbOrTx, caseId: string, actorId: string, kind: EmergencyUpdateKind, body: string | null, stepKey: string | null = null): Promise<void> {
  const now = new Date();
  await tx.insert(emergencyCaseUpdates).values({ caseId, kind, stepKey, body, createdByUserId: actorId, createdAt: now });
  await tx.update(emergencyCases).set({ lastUpdateAt: now }).where(eq(emergencyCases.id, caseId));
}

async function lockCase(tx: DbOrTx, id: string): Promise<CaseRow> {
  const [row] = await tx.select().from(emergencyCases).where(eq(emergencyCases.id, id)).for("update").limit(1);
  if (!row) throw new ActionError("This case could not be found.", { code: "not_found" });
  return row;
}

function assertOpen(row: CaseRow): void {
  if (row.status === "closed") throw new ActionError("This case is closed. Reopen it to make changes.", { code: "invalid_state" });
}

async function assertCountry(tx: DbOrTx, code: string | null): Promise<void> {
  if (!code) return;
  const [c] = await tx.select({ code: countries.code }).from(countries).where(eq(countries.code, code)).limit(1);
  if (!c) throw new ActionError("Choose a country from the list.", { fieldErrors: { countryCode: ["Choose a country from the list"] } });
}

/** The latest placement of a People Portal account (a help request raised from the portal). */
async function latestPlacementOf(tx: DbOrTx, userId: string): Promise<string | null> {
  const [row] = await tx
    .select({ id: placements.id })
    .from(placements)
    .innerJoin(candidateProfiles, eq(candidateProfiles.id, placements.candidateId))
    .where(eq(candidateProfiles.userId, userId))
    .orderBy(desc(placements.placedOn), desc(placements.createdAt))
    .limit(1);
  return row?.id ?? null;
}

function caseAlertData(row: Pick<CaseRow, "code" | "kind">, change: "opened" | "stale", hours?: number): Record<string, unknown> {
  return { forStaff: true, change, [change]: true, code: row.code, kindText: EMERGENCY_KIND_LABELS[row.kind], hours };
}

/**
 * Open a case (candidates.manage), blank or from a help request: the request's worker (CV), the portal account's
 * latest placement and the country are copied from it, and the help request is linked (its status is not changed).
 * A CV code links a CV on a blank case. The person opening the case is its first owner.
 */
export async function openEmergencyCase(ctx: StaffContext, input: OpenCaseInput): Promise<{ id: string; code: string }> {
  assertCan(ctx, EMERGENCY_PERMISSION);
  return db.transaction(async (tx) => {
    let cvSubmissionId: string | null = null;
    let placementId: string | null = null;
    let personName = input.personName;
    let countryCode = input.countryCode;
    let helpRequestCode: string | null = null;
    if (input.helpRequestId) {
      const [hr] = await tx
        .select({ id: helpRequests.id, code: helpRequests.code, cvSubmissionId: helpRequests.cvSubmissionId, requesterUserId: helpRequests.requesterUserId, countryCode: helpRequests.countryCode, cvName: cvSubmissions.name })
        .from(helpRequests)
        .leftJoin(cvSubmissions, eq(cvSubmissions.id, helpRequests.cvSubmissionId))
        .where(eq(helpRequests.id, input.helpRequestId))
        .limit(1);
      if (!hr) throw new ActionError("This help request could not be found.", { code: "not_found" });
      helpRequestCode = hr.code;
      cvSubmissionId = hr.cvSubmissionId;
      placementId = hr.requesterUserId ? await latestPlacementOf(tx, hr.requesterUserId) : null;
      personName ??= hr.cvName;
      countryCode ??= hr.countryCode;
    }
    if (input.cvCode && !cvSubmissionId) {
      const [cv] = await tx.select({ id: cvSubmissions.id, name: cvSubmissions.name, countryCode: cvSubmissions.preferredCountryCode }).from(cvSubmissions).where(eq(cvSubmissions.code, input.cvCode)).limit(1);
      if (!cv) throw new ActionError("No CV has this code.", { fieldErrors: { cvCode: ["No CV has this code"] } });
      cvSubmissionId = cv.id;
      personName ??= cv.name;
      countryCode ??= cv.countryCode;
    }
    if (!personName) throw new ActionError("Enter the worker's name.", { fieldErrors: { personName: ["Enter the worker's name"] } });
    await assertCountry(tx, countryCode);

    const code = await nextCode("EMG", { tx });
    const [created] = await tx
      .insert(emergencyCases)
      .values({
        code,
        kind: input.kind,
        personName,
        cvSubmissionId,
        placementId,
        helpRequestId: input.helpRequestId ?? null,
        countryCode,
        place: input.place,
        employerName: input.employerName,
        reportedBy: input.reportedBy,
        ownerUserId: ctx.user.id,
        createdByUserId: ctx.user.id,
      })
      .returning({ id: emergencyCases.id, code: emergencyCases.code, kind: emergencyCases.kind });
    await addUpdate(tx, created!.id, ctx.user.id, "status", helpRequestCode ? `Case opened from help request ${helpRequestCode}.` : "Case opened.");
    if (input.note) await addUpdate(tx, created!.id, ctx.user.id, "note", input.note);
    await audit({ action: "emergency_case.opened", entityType: "emergency_case", entityId: created!.id, actorUserId: ctx.user.id, actorType: "staff", metadata: { code, kind: input.kind, fromHelpRequest: Boolean(input.helpRequestId) }, tx });
    await notifyStaff({ event: "emergency.case_alert", permission: EMERGENCY_PERMISSION, data: caseAlertData(created!, "opened"), link: emergencyCasePath(created!.id), dedupeKey: `emergency-opened:${created!.id}` }, { tx });
    return { id: created!.id, code };
  });
}

/** Edit the facts and owner of an open case (candidates.manage). */
export async function editEmergencyCase(ctx: StaffContext, input: EditCaseInput): Promise<{ changed: boolean }> {
  assertCan(ctx, EMERGENCY_PERMISSION);
  return db.transaction(async (tx) => {
    const row = await lockCase(tx, input.id);
    assertOpen(row);
    await assertCountry(tx, input.countryCode);
    const ownerUserId = input.ownerUserId ?? null;
    if (ownerUserId && ownerUserId !== row.ownerUserId) await assertAssignableStaff(ownerUserId, EMERGENCY_PERMISSION, tx);
    const next = { kind: input.kind, personName: input.personName, countryCode: input.countryCode, place: input.place, employerName: input.employerName, reportedBy: input.reportedBy, ownerUserId };
    const labels: Record<keyof typeof next, string> = { kind: "kind", personName: "name", countryCode: "country", place: "place", employerName: "employer", reportedBy: "reported by", ownerUserId: "owner" };
    const changed = (Object.keys(next) as (keyof typeof next)[]).filter((k) => (row[k] ?? null) !== (next[k] ?? null));
    if (!changed.length) return { changed: false };
    await tx.update(emergencyCases).set(next).where(eq(emergencyCases.id, row.id));
    const kindNote = changed.includes("kind") ? ` Kind is now ${EMERGENCY_KIND_LABELS[input.kind]}.` : "";
    await addUpdate(tx, row.id, ctx.user.id, "status", `Details changed: ${changed.map((k) => labels[k]).join(", ")}.${kindNote}`);
    await audit({ action: "emergency_case.updated", entityType: "emergency_case", entityId: row.id, actorUserId: ctx.user.id, actorType: "staff", metadata: { code: row.code, fields: changed }, tx });
    return { changed: true };
  });
}

/** A note or a contact made (candidates.manage). */
export async function addEmergencyCaseNote(ctx: StaffContext, input: { id: string; kind: "note" | "contact"; body: string }): Promise<void> {
  assertCan(ctx, EMERGENCY_PERMISSION);
  await db.transaction(async (tx) => {
    const row = await lockCase(tx, input.id);
    assertOpen(row);
    await addUpdate(tx, row.id, ctx.user.id, input.kind, input.body);
  });
}

/** Tick or untick a step of the case's checklist (candidates.manage). */
export async function toggleEmergencyCaseStep(ctx: StaffContext, input: { id: string; step: string; done: boolean }): Promise<void> {
  assertCan(ctx, EMERGENCY_PERMISSION);
  await db.transaction(async (tx) => {
    const row = await lockCase(tx, input.id);
    assertOpen(row);
    const step = checklistStep(row.kind, input.step);
    if (!step) throw new ActionError("This step is not on the checklist of this case.", { code: "invalid_state" });
    const isDone = input.step in row.checklist;
    if (isDone === input.done) return;
    const checklist: EmergencyChecklistState = { ...row.checklist };
    if (input.done) checklist[input.step] = { doneAt: new Date().toISOString(), byUserId: ctx.user.id };
    else delete checklist[input.step];
    await tx.update(emergencyCases).set({ checklist }).where(eq(emergencyCases.id, row.id));
    await addUpdate(tx, row.id, ctx.user.id, "step", `${input.done ? "Done" : "Marked not done"}: ${step.label}`, input.step);
  });
}

/** Open → In progress, or reopen a closed case as In progress (candidates.manage). A case without an owner gets the caller. */
export async function workOnEmergencyCase(ctx: StaffContext, id: string): Promise<void> {
  assertCan(ctx, EMERGENCY_PERMISSION);
  await db.transaction(async (tx) => {
    const row = await lockCase(tx, id);
    if (row.status === "in_progress") return;
    await tx.update(emergencyCases).set({ status: "in_progress", closedAt: null, ownerUserId: row.ownerUserId ?? ctx.user.id }).where(eq(emergencyCases.id, row.id));
    await addUpdate(tx, row.id, ctx.user.id, "status", row.status === "closed" ? "Case reopened." : "Work on the case started.");
    await audit({ action: row.status === "closed" ? "emergency_case.reopened" : "emergency_case.started", entityType: "emergency_case", entityId: row.id, actorUserId: ctx.user.id, actorType: "staff", metadata: { code: row.code }, tx });
  });
}

/** Close with a short outcome (candidates.manage). */
export async function closeEmergencyCase(ctx: StaffContext, input: { id: string; outcome: string }): Promise<void> {
  assertCan(ctx, EMERGENCY_PERMISSION);
  await db.transaction(async (tx) => {
    const row = await lockCase(tx, input.id);
    assertOpen(row);
    await tx.update(emergencyCases).set({ status: "closed", closedAt: new Date(), outcome: input.outcome }).where(eq(emergencyCases.id, row.id));
    await addUpdate(tx, row.id, ctx.user.id, "status", `Case closed. Outcome: ${input.outcome}`);
    await audit({ action: "emergency_case.closed", entityType: "emergency_case", entityId: row.id, actorUserId: ctx.user.id, actorType: "staff", metadata: { code: row.code, kind: row.kind }, tx });
  });
}

/** Stale reminder data for the background task (see alerts.ts). */
export function staleAlertData(row: Pick<CaseRow, "code" | "kind">, hours: number): Record<string, unknown> {
  return caseAlertData(row, "stale", hours);
}

// ---------------------------------------------------------------------------------------------------------------------
// Privacy
// ---------------------------------------------------------------------------------------------------------------------

const ERASED = "Removed at the person's request";

/**
 * Erasure of a CV (privacy module hook): the cases of that CV keep their code, kind, status and dates, but the name,
 * place, employer, reporter, outcome and every note are cleared, and the CV link is removed. Returns the cases changed.
 */
export async function clearCaseTextForCv(cvSubmissionId: string, tx: DbOrTx): Promise<number> {
  const cases = await tx.select({ id: emergencyCases.id }).from(emergencyCases).where(eq(emergencyCases.cvSubmissionId, cvSubmissionId));
  if (!cases.length) return 0;
  const ids = cases.map((c) => c.id);
  await tx
    .update(emergencyCases)
    .set({ personName: "Erased", place: null, employerName: null, reportedBy: null, outcome: sql`case when ${emergencyCases.outcome} is null then null else ${ERASED} end`, cvSubmissionId: null })
    .where(inArray(emergencyCases.id, ids));
  await tx
    .update(emergencyCaseUpdates)
    .set({ body: sql`case when ${emergencyCaseUpdates.kind} = 'step' then null else ${ERASED} end` })
    .where(inArray(emergencyCaseUpdates.caseId, ids));
  return ids.length;
}

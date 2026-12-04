import "server-only";

import { and, eq, inArray, isNull } from "drizzle-orm";
import type { z } from "zod";

import { db, type DbOrTx } from "@/db";
import { applications, cvSubmissions, employerWatchAllowances, employerWatchFlags, jobs, organizations, requirementRequests } from "@/db/schema";
import type { EmployerWatchReason } from "@/db/schema/employer-watch";
import { ActionError, zodFieldErrors } from "@/lib/actions";
import { audit } from "@/modules/audit";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { notifyStaff } from "@/modules/notifications";

import { WATCH_REASON_LABELS, type WatchSubjectKind } from "./constants";
import { allowanceSubjectColumn } from "./guard";
import { employerWatchListHref } from "./links";
import { canFlagLevel } from "./rules";
import { addFlagSchema, allowSchema, clearFlagSchema, removeAllowanceSchema, type AddFlagInput, type AllowInput, type ClearFlagInput, type RemoveAllowanceInput } from "./schemas";

/**
 * Employer watch list writes (staff only). Flags are never edited or deleted: they are cleared with a reason. Allowances
 * ("allow anyway") are revoked, never deleted. Audit metadata carries ids and enum keys only (never the details or a
 * reason text), and the one notification (a Do not send flag added or cleared) goes to staff only.
 */

const FORBIDDEN = "You do not have permission to do this.";

function requirePermission(ctx: StaffContext, permission: "orgs.manage" | ["orgs.manage", "candidates.manage"]): void {
  if (!staffCan(ctx, permission, "any")) throw new ActionError(FORBIDDEN, { code: "forbidden" });
}

/** Services are called by actions (already validated) and by tests: invalid input becomes field errors, never a crash. */
function parseInput<T extends z.ZodType>(schema: T, input: unknown): z.output<T> {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new ActionError("Please correct the highlighted fields.", { code: "invalid", fieldErrors: zodFieldErrors(parsed.error) });
  return parsed.data;
}

async function loadEmployer(tx: DbOrTx, organizationId: string): Promise<{ id: string; name: string }> {
  const [org] = await tx
    .select({ id: organizations.id, name: organizations.name, type: organizations.type, deletedAt: organizations.deletedAt })
    .from(organizations)
    .where(eq(organizations.id, organizationId))
    .limit(1);
  if (!org || org.type !== "employer" || org.deletedAt) {
    throw new ActionError("Choose an employer (a company or a travel agency).", { code: "not_found", fieldErrors: { organizationId: ["Choose an employer"] } });
  }
  return { id: org.id, name: org.name };
}

/** Staff with recruitment.manage (the people who move workers) hear about Do not send flags: no details, no worker names. */
async function notifyDoNotSend(tx: DbOrTx, input: { flagId: string; employerName: string; reason: EmployerWatchReason; cleared: boolean; byName: string }): Promise<void> {
  await notifyStaff(
    {
      event: "employer_watch.changed",
      permission: "recruitment.manage",
      data: { employerName: input.employerName, cleared: input.cleared, reason: WATCH_REASON_LABELS[input.reason], byName: input.byName },
      link: employerWatchListHref(input.cleared ? "cleared" : "do_not_send"),
      dedupeKey: `employer-watch:${input.flagId}:${input.cleared ? "cleared" : "added"}`,
    },
    { tx },
  );
}

/** Add a flag. Watch needs orgs.manage or candidates.manage; Do not send needs orgs.manage. */
export async function addEmployerFlag(ctx: StaffContext, input: AddFlagInput): Promise<{ id: string; organizationId: string }> {
  requirePermission(ctx, ["orgs.manage", "candidates.manage"]);
  const data = parseInput(addFlagSchema, input);
  if (!canFlagLevel(ctx.permissions, data.level)) {
    throw new ActionError("Only someone who can manage employers can mark an employer Do not send. Add it as Watch and ask them.", {
      code: "forbidden",
      fieldErrors: { level: ["Choose Watch"] },
    });
  }
  return db.transaction(async (tx) => {
    const org = await loadEmployer(tx, data.organizationId);
    if (data.cvSubmissionId) {
      const [cv] = await tx.select({ id: cvSubmissions.id }).from(cvSubmissions).where(eq(cvSubmissions.id, data.cvSubmissionId)).limit(1);
      if (!cv) throw new ActionError("The worker's CV was not found.", { code: "not_found" });
    }
    const [flag] = await tx
      .insert(employerWatchFlags)
      .values({ organizationId: org.id, level: data.level, reason: data.reason, details: data.details, source: data.source, cvSubmissionId: data.cvSubmissionId ?? null, flaggedByUserId: ctx.user.id })
      .returning({ id: employerWatchFlags.id });
    await audit({
      action: "employer_watch.flagged",
      entityType: "employer_watch_flag",
      entityId: flag!.id,
      organizationId: org.id,
      actorUserId: ctx.user.id,
      actorType: "staff",
      metadata: { level: data.level, reason: data.reason, source: data.source, cvSubmissionId: data.cvSubmissionId ?? null },
      tx,
    });
    if (data.level === "do_not_send") await notifyDoNotSend(tx, { flagId: flag!.id, employerName: org.name, reason: data.reason, cleared: false, byName: ctx.user.displayName });
    return { id: flag!.id, organizationId: org.id };
  });
}

/** Clear a flag with a reason (orgs.manage). A Do not send flag can stay on Watch: a new Watch flag with the same facts. */
export async function clearEmployerFlag(ctx: StaffContext, input: ClearFlagInput): Promise<{ organizationId: string }> {
  requirePermission(ctx, "orgs.manage");
  const data = parseInput(clearFlagSchema, input);
  return db.transaction(async (tx) => {
    const [flag] = await tx
      .update(employerWatchFlags)
      .set({ clearedAt: new Date(), clearedByUserId: ctx.user.id, clearReason: data.reason })
      .where(and(eq(employerWatchFlags.id, data.flagId), isNull(employerWatchFlags.clearedAt)))
      .returning();
    if (!flag) {
      const [exists] = await tx.select({ id: employerWatchFlags.id }).from(employerWatchFlags).where(eq(employerWatchFlags.id, data.flagId)).limit(1);
      throw exists ? new ActionError("This flag is already cleared.", { code: "already_cleared" }) : new ActionError("Flag not found.", { code: "not_found" });
    }
    let keptFlagId: string | null = null;
    if (data.keepOnWatch && flag.level === "do_not_send") {
      const [kept] = await tx
        .insert(employerWatchFlags)
        .values({ organizationId: flag.organizationId, level: "watch", reason: flag.reason, details: flag.details, source: flag.source, cvSubmissionId: flag.cvSubmissionId, flaggedByUserId: ctx.user.id })
        .returning({ id: employerWatchFlags.id });
      keptFlagId = kept!.id;
      await audit({
        action: "employer_watch.flagged",
        entityType: "employer_watch_flag",
        entityId: keptFlagId,
        organizationId: flag.organizationId,
        actorUserId: ctx.user.id,
        actorType: "staff",
        metadata: { level: "watch", reason: flag.reason, source: flag.source, cvSubmissionId: flag.cvSubmissionId, keptFromFlagId: flag.id },
        tx,
      });
    }
    await audit({
      action: "employer_watch.cleared",
      entityType: "employer_watch_flag",
      entityId: flag.id,
      organizationId: flag.organizationId,
      actorUserId: ctx.user.id,
      actorType: "staff",
      metadata: { level: flag.level, reason: flag.reason, keptOnWatch: keptFlagId !== null, keptFlagId },
      tx,
    });
    if (flag.level === "do_not_send") {
      const [org] = await tx.select({ name: organizations.name }).from(organizations).where(eq(organizations.id, flag.organizationId)).limit(1);
      await notifyDoNotSend(tx, { flagId: flag.id, employerName: org?.name ?? "An employer", reason: flag.reason, cleared: true, byName: ctx.user.displayName });
    }
    return { organizationId: flag.organizationId };
  });
}

/** The requirement, worker (an application on one of the employer's jobs) or CV (supplied to the employer) must belong to it. */
async function assertSubjectOfEmployer(tx: DbOrTx, organizationId: string, subject: WatchSubjectKind, subjectId: string): Promise<void> {
  let belongs = false;
  if (subject === "requirement") {
    const [r] = await tx.select({ organizationId: requirementRequests.organizationId }).from(requirementRequests).where(eq(requirementRequests.id, subjectId)).limit(1);
    belongs = r?.organizationId === organizationId;
  } else if (subject === "cv_submission") {
    const [c] = await tx.select({ organizationId: cvSubmissions.placedOrganizationId }).from(cvSubmissions).where(eq(cvSubmissions.id, subjectId)).limit(1);
    belongs = c?.organizationId === organizationId;
  } else {
    const [a] = await tx
      .select({ id: applications.id })
      .from(applications)
      .innerJoin(jobs, eq(jobs.id, applications.jobId))
      .where(and(eq(applications.candidateId, subjectId), eq(jobs.organizationId, organizationId)))
      .limit(1);
    belongs = Boolean(a);
  }
  if (!belongs) throw new ActionError("This worker or requirement is not linked to this employer.", { code: "not_found" });
}

/**
 * "Allow anyway" (orgs.manage): one live allowance per active Do not send flag of the employer for the subject, so a
 * newer flag needs a new allowance. Returns how many were added (0 when it was already allowed).
 */
export async function allowDespiteFlag(ctx: StaffContext, input: AllowInput): Promise<{ allowed: number }> {
  requirePermission(ctx, "orgs.manage");
  const data = parseInput(allowSchema, input);
  return db.transaction(async (tx) => {
    const org = await loadEmployer(tx, data.organizationId);
    const flags = await tx
      .select({ id: employerWatchFlags.id })
      .from(employerWatchFlags)
      .where(and(eq(employerWatchFlags.organizationId, org.id), eq(employerWatchFlags.level, "do_not_send"), isNull(employerWatchFlags.clearedAt)));
    if (!flags.length) throw new ActionError("This employer has no active Do not send flag, so nothing needs allowing.", { code: "no_flag" });
    await assertSubjectOfEmployer(tx, org.id, data.subject, data.subjectId);
    const subject = {
      requirementId: data.subject === "requirement" ? data.subjectId : null,
      candidateId: data.subject === "candidate" ? data.subjectId : null,
      cvSubmissionId: data.subject === "cv_submission" ? data.subjectId : null,
    };
    // The live-allowance unique index is an expression index: no conflict target (docs/SCHEMA_NOTES.md §2).
    const rows = await tx
      .insert(employerWatchAllowances)
      .values(flags.map((f) => ({ flagId: f.id, ...subject, reason: data.reason, allowedByUserId: ctx.user.id })))
      .onConflictDoNothing()
      .returning({ id: employerWatchAllowances.id, flagId: employerWatchAllowances.flagId });
    if (rows.length) {
      await audit({
        action: "employer_watch.allowed",
        entityType: "employer_watch_allowance",
        entityId: rows[0]!.id,
        organizationId: org.id,
        actorUserId: ctx.user.id,
        actorType: "staff",
        metadata: { subjectType: data.subject, subjectId: data.subjectId, allowanceIds: rows.map((r) => r.id), flagIds: rows.map((r) => r.flagId) },
        tx,
      });
    }
    return { allowed: rows.length };
  });
}

/** Remove the live allowances of a subject on the employer's flags (orgs.manage); the rows stay as history. */
export async function removeAllowance(ctx: StaffContext, input: RemoveAllowanceInput): Promise<{ removed: number }> {
  requirePermission(ctx, "orgs.manage");
  const data = parseInput(removeAllowanceSchema, input);
  return db.transaction(async (tx) => {
    const flagIds = (await tx.select({ id: employerWatchFlags.id }).from(employerWatchFlags).where(eq(employerWatchFlags.organizationId, data.organizationId))).map((f) => f.id);
    const rows = flagIds.length
      ? await tx
          .update(employerWatchAllowances)
          .set({ revokedAt: new Date(), revokedByUserId: ctx.user.id })
          .where(and(inArray(employerWatchAllowances.flagId, flagIds), eq(allowanceSubjectColumn(data.subject), data.subjectId), isNull(employerWatchAllowances.revokedAt)))
          .returning({ id: employerWatchAllowances.id })
      : [];
    if (!rows.length) throw new ActionError("This allowance was already removed.", { code: "not_found" });
    await audit({
      action: "employer_watch.allowance_removed",
      entityType: "employer_watch_allowance",
      entityId: rows[0]!.id,
      organizationId: data.organizationId,
      actorUserId: ctx.user.id,
      actorType: "staff",
      metadata: { subjectType: data.subject, subjectId: data.subjectId, allowanceIds: rows.map((r) => r.id) },
      tx,
    });
    return { removed: rows.length };
  });
}

import "server-only";

import { and, asc, eq, inArray, lte, sql } from "drizzle-orm";

import { db, type DbOrTx } from "@/db";
import { cvDuplicateDismissals, cvMerges, cvSubmissions } from "@/db/schema";
import type { CvMergeFieldChanges, CvMergeMovedRows } from "@/db/schema/cv-merges";
import { ActionError } from "@/lib/actions";
import { formatDate } from "@/lib/format";
import { audit } from "@/modules/audit";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { getSetting } from "@/modules/settings";

import { CV_LINKS, cvLink, cvLinkLabel, type CvLink } from "./links";
import { cannotMergeReason, matchFields, mergedCandidateNote, mergedRemarks, orderedPair, planFill, planRestore, sameValue, undoUntil, type FillRow } from "./rules";

type CvRow = typeof cvSubmissions.$inferSelect;
type CvUpdate = Partial<typeof cvSubmissions.$inferInsert>;

/** Timestamp fields stored in field_changes (JSON keeps them as strings: turned back into dates on undo). */
const DATE_FIELDS = new Set(["remarksUpdatedAt", "candidateNoteUpdatedAt"]);
const REMARKS_FIELDS = ["staffRemarks", "remarksUpdatedAt", "remarksUpdatedByUserId"] as const;

function assertManage(ctx: StaffContext): void {
  if (!staffCan(ctx, "candidates.manage")) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
}

/** SQLSTATE along Drizzle's cause chain. */
function pgCode(error: unknown): string | null {
  let current: unknown = error;
  for (let depth = 0; current && typeof current === "object" && depth < 5; depth += 1) {
    const code = (current as { code?: unknown }).code;
    if (typeof code === "string" && /^[0-9A-Z]{5}$/.test(code)) return code;
    current = (current as { cause?: unknown }).cause;
  }
  return null;
}

/** A unique rule or a check would break (the row stays where it is). */
function isRuleViolation(error: unknown): boolean {
  const code = pgCode(error);
  return code === "23505" || code === "23514";
}

function columnOf(link: CvLink): string {
  return link.key.split(".")[1]!;
}

async function setCv(tx: DbOrTx, link: CvLink, ids: string[], to: string): Promise<void> {
  await tx.execute(sql`update ${link.table} set ${sql.identifier(columnOf(link))} = ${to} where ${inArray(link.id, ids)}`);
}

/**
 * Moves rows of one link to `to` inside a savepoint; when a unique rule breaks, row by row, leaving the rows that
 * cannot move. Returns the ids that moved.
 */
async function moveRows(tx: DbOrTx, link: CvLink, ids: string[], to: string): Promise<string[]> {
  try {
    await tx.transaction(async (sp) => setCv(sp, link, ids, to));
    return ids;
  } catch (error) {
    if (!isRuleViolation(error)) throw error;
  }
  const moved: string[] = [];
  for (const id of ids) {
    try {
      await tx.transaction(async (sp) => setCv(sp, link, [id], to));
      moved.push(id);
    } catch (error) {
      if (!isRuleViolation(error)) throw error;
    }
  }
  return moved;
}

async function lockCvs(tx: DbOrTx, ids: string[]): Promise<CvRow[]> {
  return tx.select().from(cvSubmissions).where(inArray(cvSubmissions.id, ids)).orderBy(asc(cvSubmissions.id)).for("update");
}

export type MergeResult = { mergeId: string; keptId: string; keptCode: string; mergedCode: string; moved: number; stayed: { label: string; count: number }[] };

/**
 * Merges `mergedId` into `keptId` (candidates.manage; one transaction, both CVs locked). The kept CV keeps its own
 * values, status, stage history and remarks; a blank field takes the other's value (rules.planFill) and the other's
 * remarks are appended. Linked records move to the kept CV, except rows whose move would break a unique rule (they
 * stay with the merged CV). The merged CV is hidden from the lists, and its /status note tells the candidate which
 * reference to use. Everything moved or changed is stored, so undoMerge can reverse it until undo_until.
 */
export async function mergeCvs(ctx: StaffContext, input: { keptId: string; mergedId: string; notes?: string | null }, now: Date = new Date()): Promise<MergeResult> {
  assertManage(ctx);
  const days = Math.min(30, Math.max(1, Number(await getSetting("duplicates.undo_days")) || 7));
  return db.transaction(async (tx) => {
    const rows = await lockCvs(tx, [input.keptId, input.mergedId]);
    const kept = rows.find((r) => r.id === input.keptId);
    const merged = rows.find((r) => r.id === input.mergedId);
    if (!kept || !merged) throw new ActionError("One of the two CVs was not found.");
    const matched = matchFields({ phone: kept.phone, email: kept.email, passportHash: kept.passportNumberHash }, { phone: merged.phone, email: merged.email, passportHash: merged.passportNumberHash });
    const refusal = cannotMergeReason(kept, merged, matched);
    if (refusal) throw new ActionError(refusal, { fieldErrors: { keptId: [refusal] } });

    const moved: CvMergeMovedRows = {};
    const stayed: { label: string; count: number }[] = [];
    let movedTotal = 0;
    for (const link of CV_LINKS) {
      const found = await tx
        .select({ id: link.id })
        .from(link.table)
        .where(and(eq(link.cv, merged.id), link.where))
        .for("update");
      const ids = found.map((r) => String(r.id));
      if (!ids.length) continue;
      const done = await moveRows(tx, link, ids, kept.id);
      if (done.length) moved[link.key] = done;
      movedTotal += done.length;
      if (done.length < ids.length) stayed.push({ label: link.label, count: ids.length - done.length });
    }

    const fill = planFill(kept as FillRow, merged as FillRow);
    const remarks = mergedRemarks(kept.staffRemarks, merged.code, merged.staffRemarks);
    const remarksChanged = remarks !== kept.staffRemarks;
    const keptSet: CvUpdate = { ...(fill.set as CvUpdate), ...(remarksChanged ? { staffRemarks: remarks, remarksUpdatedAt: now, remarksUpdatedByUserId: ctx.user.id } : {}) };
    const keptOld: Record<string, unknown> = {
      ...fill.old,
      ...(remarksChanged ? { staffRemarks: kept.staffRemarks, remarksUpdatedAt: kept.remarksUpdatedAt, remarksUpdatedByUserId: kept.remarksUpdatedByUserId } : {}),
    };
    if (Object.keys(keptSet).length) await tx.update(cvSubmissions).set(keptSet).where(eq(cvSubmissions.id, kept.id));
    await tx
      .update(cvSubmissions)
      .set({ mergedIntoId: kept.id, mergedAt: now, candidateNote: mergedCandidateNote(kept.code), candidateNoteUpdatedAt: now })
      .where(eq(cvSubmissions.id, merged.id));

    const fieldChanges: CvMergeFieldChanges = { kept: keptOld, merged: { candidateNote: merged.candidateNote, candidateNoteUpdatedAt: merged.candidateNoteUpdatedAt } };
    const [row] = await tx
      .insert(cvMerges)
      .values({
        keptCvSubmissionId: kept.id,
        mergedCvSubmissionId: merged.id,
        mergedCode: merged.code,
        matchedOn: matched,
        movedRows: moved,
        fieldChanges,
        status: "merged",
        undoUntil: undoUntil(now, days),
        notes: input.notes?.trim() || null,
        mergedByUserId: ctx.user.id,
      })
      .returning({ id: cvMerges.id });
    await audit({
      action: "cv.merged",
      entityType: "cv_submission",
      entityId: kept.id,
      actorUserId: ctx.user.id,
      actorType: "staff",
      metadata: {
        mergeId: row!.id,
        keptCode: kept.code,
        mergedId: merged.id,
        mergedCode: merged.code,
        matchedOn: matched,
        moved: Object.fromEntries(Object.entries(moved).map(([key, ids]) => [key, ids.length])),
        stayedWithMerged: stayed,
        fieldsFilled: Object.keys(fill.set),
      },
      tx,
    });
    return { mergeId: row!.id, keptId: kept.id, keptCode: kept.code, mergedCode: merged.code, moved: movedTotal, stayed };
  });
}

function restoreValue(key: string, value: unknown): unknown {
  return DATE_FIELDS.has(key) && typeof value === "string" ? new Date(value) : value;
}

/**
 * Undoes a merge within its undo window (candidates.manage; one transaction). Moves exactly the stored rows back,
 * restores the kept CV's fields that still hold what the merge wrote (a field staff changed since keeps its new value)
 * and the merged CV's /status note, and shows the merged CV in the lists again. Refuses, listing them, when a moved
 * row was deleted or now belongs to another CV.
 */
export async function undoMerge(ctx: StaffContext, mergeId: string, now: Date = new Date()): Promise<{ keptId: string; mergedId: string; keptCode: string; mergedCode: string; keptEdits: string[] }> {
  assertManage(ctx);
  return db.transaction(async (tx) => {
    const [merge] = await tx.select().from(cvMerges).where(eq(cvMerges.id, mergeId)).for("update").limit(1);
    if (!merge) throw new ActionError("This merge was not found.");
    if (merge.status === "undone") throw new ActionError("This merge was already undone.");
    if (merge.status === "final" || merge.undoUntil.getTime() <= now.getTime()) {
      throw new ActionError(`The undo window ended on ${formatDate(merge.undoUntil)}. The merge is final.`);
    }
    const rows = await lockCvs(tx, [merge.keptCvSubmissionId, merge.mergedCvSubmissionId]);
    const kept = rows.find((r) => r.id === merge.keptCvSubmissionId);
    const merged = rows.find((r) => r.id === merge.mergedCvSubmissionId);
    if (!kept || !merged) throw new ActionError("One of the two CVs was deleted, so this merge cannot be undone.");

    // Every moved row must still exist and still belong to the kept CV.
    const problems: string[] = [];
    const plan: { link: CvLink; ids: string[] }[] = [];
    for (const [key, ids] of Object.entries(merge.movedRows)) {
      if (!ids.length) continue;
      const link = cvLink(key);
      if (!link) {
        problems.push(`${key}: this kind of record can no longer be moved`);
        continue;
      }
      const found = await tx
        .select({ id: link.id, cv: link.cv })
        .from(link.table)
        .where(inArray(link.id, ids))
        .for("update");
      const byId = new Map(found.map((r) => [String(r.id), r.cv === null ? null : String(r.cv)]));
      const missing = ids.filter((id) => !byId.has(id)).length;
      const elsewhere = ids.filter((id) => byId.has(id) && byId.get(id) !== kept.id).length;
      if (missing) problems.push(`${link.label}: ${missing} deleted since the merge`);
      if (elsewhere) problems.push(`${link.label}: ${elsewhere} moved to another CV since the merge`);
      plan.push({ link, ids });
    }
    if (problems.length) {
      throw new ActionError(`This merge cannot be undone: ${problems.join("; ")}.`, { fieldErrors: { mergeId: problems } });
    }
    for (const { link, ids } of plan) {
      try {
        await tx.transaction(async (sp) => setCv(sp, link, ids, merged.id));
      } catch (error) {
        if (!isRuleViolation(error)) throw error;
        const message = `${cvLinkLabel(link.key)}: the merged CV already has a record that would clash, so this merge cannot be undone.`;
        throw new ActionError(message, { fieldErrors: { mergeId: [message] } });
      }
    }

    // Kept CV: restore what the merge wrote, unless staff changed it since.
    const old = merge.fieldChanges.kept ?? {};
    const written: Record<string, unknown> = {};
    for (const key of Object.keys(old)) {
      if (!(REMARKS_FIELDS as readonly string[]).includes(key)) written[key] = merged[key as keyof CvRow];
    }
    const fillOld = Object.fromEntries(Object.entries(old).filter(([key]) => !(REMARKS_FIELDS as readonly string[]).includes(key)));
    const { restore, keptEdits } = planRestore(fillOld, written, kept as unknown as Record<string, unknown>);
    if ("staffRemarks" in old) {
      const wrote = mergedRemarks((old.staffRemarks as string | null) ?? null, merged.code, merged.staffRemarks);
      if (sameValue(kept.staffRemarks, wrote)) for (const key of REMARKS_FIELDS) restore[key] = old[key] ?? null;
      else keptEdits.push("staffRemarks");
    }
    const keptSet = Object.fromEntries(Object.entries(restore).map(([key, value]) => [key, restoreValue(key, value ?? null)])) as CvUpdate;
    if (Object.keys(keptSet).length) await tx.update(cvSubmissions).set(keptSet).where(eq(cvSubmissions.id, kept.id));

    // Merged CV: visible again, with its own note back (unless staff wrote a new one since).
    const mergedOld = merge.fieldChanges.merged ?? {};
    const noteUnchanged = merged.candidateNote === mergedCandidateNote(kept.code);
    await tx
      .update(cvSubmissions)
      .set({
        mergedIntoId: null,
        mergedAt: null,
        ...(noteUnchanged
          ? { candidateNote: (mergedOld.candidateNote as string | null | undefined) ?? null, candidateNoteUpdatedAt: restoreValue("candidateNoteUpdatedAt", mergedOld.candidateNoteUpdatedAt ?? null) as Date | null }
          : {}),
      })
      .where(eq(cvSubmissions.id, merged.id));

    await tx.update(cvMerges).set({ status: "undone", undoneAt: now, undoneByUserId: ctx.user.id }).where(eq(cvMerges.id, merge.id));
    await audit({
      action: "cv.merge_undone",
      entityType: "cv_submission",
      entityId: kept.id,
      actorUserId: ctx.user.id,
      actorType: "staff",
      metadata: { mergeId: merge.id, keptCode: kept.code, mergedId: merged.id, mergedCode: merged.code, keptEdits },
      tx,
    });
    return { keptId: kept.id, mergedId: merged.id, keptCode: kept.code, mergedCode: merged.code, keptEdits };
  });
}

/** "Not the same person": the finder and the CV card stop offering this pair (candidates.manage). */
export async function dismissPair(ctx: StaffContext, input: { aId: string; bId: string; reason?: string | null }): Promise<void> {
  assertManage(ctx);
  if (input.aId === input.bId) throw new ActionError("Choose two different CVs.");
  const [low, high] = orderedPair(input.aId, input.bId);
  await db.transaction(async (tx) => {
    const rows = await lockCvs(tx, [low, high]);
    if (rows.length !== 2) throw new ActionError("One of the two CVs was not found.");
    const inserted = await tx
      .insert(cvDuplicateDismissals)
      .values({ cvSubmissionId: low, otherCvSubmissionId: high, reason: input.reason?.trim() || null, dismissedByUserId: ctx.user.id })
      .onConflictDoNothing()
      .returning({ id: cvDuplicateDismissals.id });
    if (!inserted.length) throw new ActionError("These two CVs are already kept apart.");
    await audit({
      action: "cv.duplicate_dismissed",
      entityType: "cv_submission",
      entityId: low,
      actorUserId: ctx.user.id,
      actorType: "staff",
      metadata: { dismissalId: inserted[0]!.id, codes: rows.map((r) => r.code), otherId: high },
      tx,
    });
  });
}

/** duplicates.finalise (daily): merges whose undo window is over become final (nothing else changes). */
export async function finaliseDueMerges(now: Date = new Date()): Promise<{ finalised: number }> {
  return db.transaction(async (tx) => {
    const done = await tx
      .update(cvMerges)
      .set({ status: "final", finalisedAt: now })
      .where(and(eq(cvMerges.status, "merged"), lte(cvMerges.undoUntil, now)))
      .returning({ id: cvMerges.id, keptId: cvMerges.keptCvSubmissionId, mergedCode: cvMerges.mergedCode });
    for (const row of done) {
      await audit({ action: "cv.merge_finalised", entityType: "cv_submission", entityId: row.keptId, actorType: "system", metadata: { mergeId: row.id, mergedCode: row.mergedCode }, tx });
    }
    return { finalised: done.length };
  });
}

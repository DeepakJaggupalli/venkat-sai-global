"use server";

import { revalidatePath } from "next/cache";

import { createFormAction, ok } from "@/lib/actions";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

import { DUPLICATE_MERGES_PATH, DUPLICATES_PATH } from "./rules";
import { dismissPairSchema, mergeCvsSchema, undoMergeSchema } from "./schemas";
import { dismissPair, mergeCvs, undoMerge } from "./service";

/**
 * Duplicate CVs (/admin/duplicates): merge, undo and keep apart. Each checks candidates.manage and its switch, then
 * calls the service, which checks again. Merge and undo need ops.duplicate_merge (child of ops.duplicate_finder).
 */

function revalidateCvs(...ids: string[]): void {
  revalidatePath(DUPLICATES_PATH);
  revalidatePath(DUPLICATE_MERGES_PATH);
  revalidatePath("/admin/cv-submissions");
  for (const id of ids) revalidatePath(`/admin/cv-submissions/${id}`);
}

export const mergeCvsAction = createFormAction(mergeCvsSchema, async ({ aId, bId, keptId, notes }) => {
  const ctx = await requireStaff("candidates.manage");
  await assertFeature("ops.duplicate_merge");
  const mergedId = keptId === aId ? bId : aId;
  const result = await mergeCvs(ctx, { keptId, mergedId, notes });
  revalidateCvs(keptId, mergedId);
  const stayed = result.stayed.length ? ` Kept with the merged CV: ${result.stayed.map((s) => `${s.label} (${s.count})`).join(", ")}.` : "";
  return ok({ keptId: result.keptId }, `${result.mergedCode} merged into ${result.keptCode}. ${result.moved} linked record${result.moved === 1 ? "" : "s"} moved.${stayed}`);
});

export const undoMergeAction = createFormAction(undoMergeSchema, async ({ mergeId }) => {
  const ctx = await requireStaff("candidates.manage");
  await assertFeature("ops.duplicate_merge");
  const result = await undoMerge(ctx, mergeId);
  revalidateCvs(result.keptId, result.mergedId);
  const edits = result.keptEdits.length ? " Fields changed since the merge kept their new values." : "";
  return ok(undefined, `Merge undone: ${result.mergedCode} is a separate CV again.${edits}`);
});

export const dismissPairAction = createFormAction(dismissPairSchema, async ({ aId, bId, reason }) => {
  const ctx = await requireStaff("candidates.manage");
  await assertFeature("ops.duplicate_finder");
  await dismissPair(ctx, { aId, bId, reason });
  revalidateCvs(aId, bId);
  return ok(undefined, "Kept apart. This pair will not be offered again.");
});

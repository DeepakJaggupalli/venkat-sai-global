"use server";

import { revalidatePath } from "next/cache";

import { createAction, createFormAction, ok } from "@/lib/actions";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

import { RETURNING_PATH } from "./rules";
import { closeReturnSchema, markRedeployedSchema, reopenReturnSchema, staffReturnSchema } from "./schemas";
import { closeReturn, reopenReturn, saveReturnByStaff } from "./service";

/**
 * Staff actions for returning workers (the list, its dialogs and the CV page card). Each one checks the switch and
 * candidates.manage; the service checks the permission and the CV again.
 */

function revalidate(cvSubmissionId: string): void {
  revalidatePath(RETURNING_PATH);
  revalidatePath(`/admin/cv-submissions/${cvSubmissionId}`);
}

export const saveReturnAction = createFormAction(staffReturnSchema, async (input) => {
  await assertFeature("ops.returning_workers");
  const ctx = await requireStaff("candidates.manage");
  const saved = await saveReturnByStaff(ctx, input);
  revalidate(saved.cvSubmissionId);
  return ok(undefined, input.situation === "back" ? "Saved: the worker is in the Available list." : "Saved: the worker is in the Coming back list.");
});

export const closeReturnAction = createFormAction(closeReturnSchema, async (input) => {
  await assertFeature("ops.returning_workers");
  const ctx = await requireStaff("candidates.manage");
  const { cvSubmissionId } = await closeReturn(ctx, input);
  revalidate(cvSubmissionId);
  return ok(undefined, "Closed.");
});

/** "Mark redeployed" on the hint for a later application with the same number. */
export const markRedeployedAction = createAction(markRedeployedSchema, async ({ id, newCvSubmissionId }) => {
  await assertFeature("ops.returning_workers");
  const ctx = await requireStaff("candidates.manage");
  const { cvSubmissionId } = await closeReturn(ctx, { id, outcome: "redeployed", newCvSubmissionId });
  revalidate(cvSubmissionId);
  return ok(undefined, "Closed as redeployed.");
});

export const reopenReturnAction = createFormAction(reopenReturnSchema, async (input) => {
  await assertFeature("ops.returning_workers");
  const ctx = await requireStaff("candidates.manage");
  const { cvSubmissionId } = await reopenReturn(ctx, input);
  revalidate(cvSubmissionId);
  return ok(undefined, "Reopened: the worker is in the Available list.");
});

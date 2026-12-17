"use server";

import { createFormAction, ok } from "@/lib/actions";
import { resolveContractCheckSchema, staffContractAnswerSchema } from "@/modules/contract-checks/schemas";
import { recordContractAnswer, resolveContractCheck } from "@/modules/contract-checks/service";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

/*
 * No revalidatePath here. Both forms disappear once they succeed (a resolved item leaves the Open list; the CV card
 * swaps the form for the result), and a revalidating action sends the re-rendered page in its response, which removes
 * the form before ActionForm can show the toast that confirms (and announces) the change. ActionForm refreshes the
 * page after the toast instead; the other pages that show contract checks are dynamic and load fresh when opened.
 */

/** Same switches as the Contract problems page (page not found while either is off). */
export const resolveContractCheckAction = createFormAction(resolveContractCheckSchema, async ({ id, outcome, note }) => {
  const ctx = await requireStaff("candidates.manage");
  await assertFeature("ops.worker_checkins", "ops.contract_checks");
  await resolveContractCheck(ctx, id, { outcome, note });
  return ok(undefined, "Marked as resolved.");
});

export const recordContractAnswerAction = createFormAction(staffContractAnswerSchema, async ({ cvSubmissionId, answer, comment }) => {
  await assertFeature("ops.worker_checkins", "ops.contract_checks");
  const ctx = await requireStaff("candidates.manage");
  await recordContractAnswer(ctx, cvSubmissionId, { answer, comment });
  return ok(undefined, "Answer recorded.");
});

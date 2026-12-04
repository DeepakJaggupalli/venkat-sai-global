"use server";

import { createAction, createFormAction, ok } from "@/lib/actions";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

import { addFlagSchema, allowSchema, clearFlagSchema, removeAllowanceSchema } from "./schemas";
import { addEmployerFlag, allowDespiteFlag, clearEmployerFlag, removeAllowance } from "./service";

/*
 * No revalidatePath here: every page that shows the watch list is dynamic, and ActionForm / ActionButton refresh the
 * route after their toast. Revalidating would re-render the page in the same round trip as the result, which removes
 * the Clear and Allow forms (the cleared flag and the blocked notice are gone) before they can toast and close.
 */

/** Add an employer to the watch list. Returns the organisation id so the form can open the employer page. */
export const addFlagAction = createFormAction(addFlagSchema, async (input) => {
  const ctx = await requireStaff(["orgs.manage", "candidates.manage"], "any");
  await assertFeature("ops.employer_watch");
  const flag = await addEmployerFlag(ctx, input);
  return ok({ id: flag.organizationId }, input.level === "do_not_send" ? "Marked Do not send. Staff who move workers were told." : "Added to the watch list.");
});

export const clearFlagAction = createFormAction(clearFlagSchema, async (input) => {
  const ctx = await requireStaff("orgs.manage");
  await assertFeature("ops.employer_watch");
  await clearEmployerFlag(ctx, input);
  return ok(undefined, input.keepOnWatch ? "Cleared. The employer stays on Watch." : "Flag cleared. The history is kept.");
});

export const allowAction = createFormAction(allowSchema, async (input) => {
  const ctx = await requireStaff("orgs.manage");
  await assertFeature("ops.employer_watch");
  const { allowed } = await allowDespiteFlag(ctx, input);
  return ok(undefined, allowed ? "Allowed. Staff can go ahead with this one." : "This was already allowed.");
});

export const removeAllowanceAction = createAction(removeAllowanceSchema, async (input) => {
  const ctx = await requireStaff("orgs.manage");
  await assertFeature("ops.employer_watch");
  await removeAllowance(ctx, input);
  return ok(undefined, "Allowance removed. The step is blocked again.");
});

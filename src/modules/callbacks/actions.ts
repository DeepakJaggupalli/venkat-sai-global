"use server";

import { revalidatePath } from "next/cache";

import { createAction, createFormAction, ok } from "@/lib/actions";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

import { CALLBACK_ADMIN_PATH, CALLBACK_OUTCOME_LABELS, CALLBACK_PERMISSION, callbackAdminHref } from "./rules";
import { callbackCvSchema, callbackIdSchema, callbackOutcomeSchema } from "./schemas";
import { assignCallbackToMe, createCallbackTask, logCallbackOutcome, makeCallbackCv, revealCallbackPhone } from "./service";

/**
 * Call-backs queue actions (/admin/call-backs). Each checks the switch and candidates.manage, then calls the service,
 * which checks both again and re-reads the request from the database. The public form's action is in
 * src/app/(public)/call-back/actions.ts.
 */

async function guard() {
  await assertFeature("site.callbacks");
  return requireStaff(CALLBACK_PERMISSION);
}

function revalidate(id: string): void {
  revalidatePath(CALLBACK_ADMIN_PATH);
  revalidatePath(callbackAdminHref(id));
}

export const assignCallbackToMeAction = createAction(callbackIdSchema, async ({ id }) => {
  const ctx = await guard();
  await assignCallbackToMe(ctx, id);
  revalidate(id);
  return ok(undefined, "Assigned to you");
});

export const logCallbackOutcomeAction = createFormAction(callbackOutcomeSchema, async (input) => {
  const ctx = await guard();
  const result = await logCallbackOutcome(ctx, input);
  revalidate(input.id);
  return ok(result, result.closed ? `Call logged: ${CALLBACK_OUTCOME_LABELS[result.outcome]}. The request is closed.` : `Call logged: ${CALLBACK_OUTCOME_LABELS[result.outcome]}.`);
});

export const revealCallbackPhoneAction = createAction(callbackIdSchema, async ({ id }) => {
  const ctx = await guard();
  return ok({ value: await revealCallbackPhone(ctx, id) });
});

export const createCallbackTaskAction = createAction(callbackIdSchema, async ({ id }) => {
  const ctx = await guard();
  const result = await createCallbackTask(ctx, id);
  revalidate(id);
  revalidatePath("/admin/tasks");
  return ok(result, "Task created for you");
});

export const makeCallbackCvAction = createFormAction(callbackCvSchema, async (input) => {
  const ctx = await guard();
  const result = await makeCallbackCv(ctx, input);
  revalidate(input.id);
  revalidatePath("/admin/cv-submissions");
  return ok(result, result.created ? `CV ${result.code} created` : `Linked to CV ${result.code}, which has the same number`);
});

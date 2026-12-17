"use server";

import { revalidatePath } from "next/cache";

import { createAction, createFormAction, ok } from "@/lib/actions";
import { requireStaff } from "@/modules/identity/authz";
import { assignHelpSchema, helpNoteSchema, helpRequestIdSchema, resolveHelpSchema } from "@/modules/help-requests/schemas";
import { addHelpRequestNote, assignHelpRequest, resolveHelpRequest, takeHelpRequest } from "@/modules/help-requests/service";
import { assertFeature } from "@/modules/settings/feature-gate";

function revalidate(id: string): void {
  revalidatePath("/admin/help-requests");
  revalidatePath(`/admin/help-requests/${id}`);
  revalidatePath("/admin");
}

export const takeHelpRequestAction = createAction(helpRequestIdSchema, async ({ id }) => {
  const ctx = await requireStaff("candidates.manage");
  await assertFeature("ops.help_requests");
  await takeHelpRequest(ctx, id);
  revalidate(id);
  return ok(undefined, "You are working on this request. Contact the worker now.");
});

/** Signature fits AssignSelect: ({ id, assigneeUserId }). */
export const assignHelpRequestAction = createAction(assignHelpSchema, async ({ id, assigneeUserId }) => {
  const ctx = await requireStaff("candidates.manage");
  await assertFeature("ops.help_requests");
  await assignHelpRequest(ctx, id, assigneeUserId);
  revalidate(id);
  return ok(undefined, assigneeUserId ? "Request assigned." : "Request unassigned. It is waiting again.");
});

export const addHelpRequestNoteAction = createFormAction(helpNoteSchema, async ({ id, note }) => {
  const ctx = await requireStaff("candidates.manage");
  await assertFeature("ops.help_requests");
  await addHelpRequestNote(ctx, id, note);
  revalidate(id);
  return ok(undefined, "Note added.");
});

export const resolveHelpRequestAction = createFormAction(resolveHelpSchema, async ({ id, outcome, note }) => {
  const ctx = await requireStaff("candidates.manage");
  await assertFeature("ops.help_requests");
  await resolveHelpRequest(ctx, id, { outcome, note });
  revalidate(id);
  return ok(undefined, "Request resolved.");
});

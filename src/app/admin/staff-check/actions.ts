"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";

import { createAction, createFormAction, ok } from "@/lib/actions";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";
import { staffCheckAdminHref } from "@/modules/staff-check/links";
import { setListedSchema, staffVerificationFormSchema, staffVerificationIdSchema } from "@/modules/staff-check/schemas";
import { removeStaffVerification, saveStaffVerification, setStaffVerificationListed } from "@/modules/staff-check/service";

/** Command Centre actions of "Verify our staff" (users.manage; the service checks again). */

function refresh(id?: string): void {
  revalidatePath(staffCheckAdminHref());
  if (id) revalidatePath(staffCheckAdminHref(id));
}

export const saveStaffVerificationAction = createFormAction(staffVerificationFormSchema, async (input) => {
  const ctx = await requireStaff("users.manage");
  await assertFeature("site.staff_check");
  const { id } = await saveStaffVerification(ctx, input);
  refresh(id);
  return ok({ id }, input.id ? "Saved." : "Team member added. The public check now confirms their contacts.");
});

export const setStaffVerificationListedAction = createAction(setListedSchema, async ({ id, listed }) => {
  const ctx = await requireStaff("users.manage");
  await assertFeature("site.staff_check");
  await setStaffVerificationListed(ctx, id, listed);
  refresh(id);
  return ok(undefined, listed ? "Shown on the public check." : "Hidden from the public check.");
});

export const removeStaffVerificationAction = createAction(staffVerificationIdSchema, async ({ id }) => {
  const ctx = await requireStaff("users.manage");
  await assertFeature("site.staff_check");
  await removeStaffVerification(ctx, id);
  refresh();
  redirect(staffCheckAdminHref());
});

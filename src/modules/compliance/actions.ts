"use server";

import { revalidatePath } from "next/cache";

import { createAction, createFormAction, ok } from "@/lib/actions";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

import { COMPLIANCE_FEATURE, COMPLIANCE_MANAGE, COMPLIANCE_PATH, EMIGRATE_FEATURE, EMIGRATE_MANAGE, EMIGRATE_PERMISSIONS_PATH, REQUIREMENTS_PATH } from "./labels";
import { complianceItemDoneSchema, complianceItemIdSchema, complianceItemSaveSchema, emigratePermissionIdSchema, emigratePermissionSaveSchema } from "./schemas";
import { markComplianceItemDone, markComplianceItemNotNeeded, removeComplianceItem, removeEmigratePermission, saveComplianceItem, saveEmigratePermission } from "./service";

/** The compliance page and the office calendar (compliance dates show there). */
function revalidateCompliance(): void {
  revalidatePath(COMPLIANCE_PATH);
  revalidatePath("/admin/calendar");
}

function revalidatePermissions(requirementId: string): void {
  revalidatePath(`${REQUIREMENTS_PATH}/${requirementId}`);
  revalidatePath(EMIGRATE_PERMISSIONS_PATH);
}

export const saveComplianceItemAction = createFormAction(complianceItemSaveSchema, async (input) => {
  const ctx = await requireStaff(COMPLIANCE_MANAGE);
  await assertFeature(COMPLIANCE_FEATURE);
  const { id } = await saveComplianceItem(ctx, input);
  revalidateCompliance();
  return ok({ id }, input.id ? "Date saved." : "Date added.");
});

export const markComplianceItemDoneAction = createFormAction(complianceItemDoneSchema, async (input) => {
  const ctx = await requireStaff(COMPLIANCE_MANAGE);
  await assertFeature(COMPLIANCE_FEATURE);
  const { nextDueOn } = await markComplianceItemDone(ctx, input);
  revalidateCompliance();
  return ok(undefined, nextDueOn ? `Marked done. The next date (${nextDueOn}) is on Upcoming: check it against the official source.` : "Marked done.");
});

export const markComplianceItemNotNeededAction = createAction(complianceItemIdSchema, async ({ id }) => {
  const ctx = await requireStaff(COMPLIANCE_MANAGE);
  await assertFeature(COMPLIANCE_FEATURE);
  await markComplianceItemNotNeeded(ctx, id);
  revalidateCompliance();
  return ok(undefined, "Marked not needed.");
});

export const removeComplianceItemAction = createAction(complianceItemIdSchema, async ({ id }) => {
  const ctx = await requireStaff(COMPLIANCE_MANAGE);
  await assertFeature(COMPLIANCE_FEATURE);
  await removeComplianceItem(ctx, id);
  revalidateCompliance();
  return ok(undefined, "Date removed.");
});

export const saveEmigratePermissionAction = createFormAction(emigratePermissionSaveSchema, async (input) => {
  const ctx = await requireStaff(EMIGRATE_MANAGE);
  await assertFeature(EMIGRATE_FEATURE);
  const { requirementId } = await saveEmigratePermission(ctx, input);
  revalidatePermissions(requirementId);
  return ok(undefined, input.id ? "Permission saved." : "Permission added.");
});

export const removeEmigratePermissionAction = createAction(emigratePermissionIdSchema, async ({ id }) => {
  const ctx = await requireStaff(EMIGRATE_MANAGE);
  await assertFeature(EMIGRATE_FEATURE);
  const { requirementId } = await removeEmigratePermission(ctx, id);
  revalidatePermissions(requirementId);
  return ok(undefined, "Permission removed.");
});

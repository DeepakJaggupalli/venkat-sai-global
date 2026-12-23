"use server";

import { revalidatePath } from "next/cache";

import { createAction, createFormAction, ok } from "@/lib/actions";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

import { EMERGENCIES_FEATURE, EMERGENCIES_PATH, EMERGENCY_FROM_HELP_FEATURE, EMERGENCY_PERMISSION, WELFARE_FEATURE, WELFARE_PATH, WELFARE_PERMISSION } from "./rules";
import { caseIdSchema, caseNoteSchema, closeCaseSchema, editCaseSchema, openCaseSchema, saveCvWelfareSchema, saveMobilisationWelfareSchema, toggleStepSchema } from "./schemas";
import {
  addEmergencyCaseNote,
  closeEmergencyCase,
  editEmergencyCase,
  openEmergencyCase,
  saveCvWelfare,
  saveMobilisationWelfare,
  toggleEmergencyCaseStep,
  workOnEmergencyCase,
} from "./service";

/*
 * Staff actions of worker insurance, PDOT and emergency cases: permission and switch here, the permission again in the
 * service (which also audits).
 */

export const saveCvWelfareAction = createFormAction(saveCvWelfareSchema, async (input) => {
  const ctx = await requireStaff(WELFARE_PERMISSION);
  await assertFeature(WELFARE_FEATURE);
  const { changed } = await saveCvWelfare(ctx, input);
  revalidatePath(`/admin/cv-submissions/${input.cvSubmissionId}`);
  revalidatePath(WELFARE_PATH);
  revalidatePath("/talent/travel");
  return ok(undefined, changed ? "Insurance and PDOT saved." : "Nothing changed.");
});

export const saveMobilisationWelfareAction = createFormAction(saveMobilisationWelfareSchema, async (input) => {
  const ctx = await requireStaff(WELFARE_PERMISSION);
  // Used only from /admin/mobilisation/[id]: also refused while the Mobilisation area is off.
  await assertFeature("admin.mobilisation", WELFARE_FEATURE);
  const { changed } = await saveMobilisationWelfare(ctx, input);
  revalidatePath(`/admin/mobilisation/${input.mobilisationId}`);
  revalidatePath(WELFARE_PATH);
  revalidatePath("/talent/travel");
  return ok(undefined, changed ? "Insurance saved." : "Nothing changed.");
});

function refreshCase(id: string): void {
  revalidatePath(EMERGENCIES_PATH);
  revalidatePath(`${EMERGENCIES_PATH}/${id}`);
}

export const openEmergencyCaseAction = createFormAction(openCaseSchema, async (input) => {
  const ctx = await requireStaff(EMERGENCY_PERMISSION);
  await assertFeature(EMERGENCIES_FEATURE);
  if (input.helpRequestId) await assertFeature(EMERGENCY_FROM_HELP_FEATURE);
  const created = await openEmergencyCase(ctx, input);
  revalidatePath(EMERGENCIES_PATH);
  if (input.helpRequestId) revalidatePath(`/admin/help-requests/${input.helpRequestId}`);
  return ok({ id: created.id }, `Case ${created.code} opened.`);
});

export const editEmergencyCaseAction = createFormAction(editCaseSchema, async (input) => {
  const ctx = await requireStaff(EMERGENCY_PERMISSION);
  await assertFeature(EMERGENCIES_FEATURE);
  const { changed } = await editEmergencyCase(ctx, input);
  refreshCase(input.id);
  return ok(undefined, changed ? "Case details saved." : "Nothing changed.");
});

export const addEmergencyCaseNoteAction = createFormAction(caseNoteSchema, async (input) => {
  const ctx = await requireStaff(EMERGENCY_PERMISSION);
  await assertFeature(EMERGENCIES_FEATURE);
  await addEmergencyCaseNote(ctx, input);
  refreshCase(input.id);
  return ok(undefined, input.kind === "contact" ? "Contact added to the timeline." : "Note added.");
});

export const toggleEmergencyCaseStepAction = createAction(toggleStepSchema, async (input) => {
  const ctx = await requireStaff(EMERGENCY_PERMISSION);
  await assertFeature(EMERGENCIES_FEATURE);
  await toggleEmergencyCaseStep(ctx, input);
  refreshCase(input.id);
  return ok(undefined, input.done ? "Step done." : "Step marked not done.");
});

export const workOnEmergencyCaseAction = createAction(caseIdSchema, async ({ id }) => {
  const ctx = await requireStaff(EMERGENCY_PERMISSION);
  await assertFeature(EMERGENCIES_FEATURE);
  await workOnEmergencyCase(ctx, id);
  refreshCase(id);
  return ok(undefined, "The case is in progress.");
});

export const closeEmergencyCaseAction = createFormAction(closeCaseSchema, async (input) => {
  const ctx = await requireStaff(EMERGENCY_PERMISSION);
  await assertFeature(EMERGENCIES_FEATURE);
  await closeEmergencyCase(ctx, input);
  refreshCase(input.id);
  return ok(undefined, "Case closed.");
});

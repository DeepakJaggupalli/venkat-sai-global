"use server";

import { revalidatePath } from "next/cache";

import { createAction, createFormAction, ok } from "@/lib/actions";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

import { MEDICAL_VISA_FEATURE, MEDICAL_VISA_PATH, TRAVEL_STEPS_PERMISSION } from "./rules";
import { moveCvForStepSchema, saveTravelStepsSchema, travelStepsCvSchema } from "./schemas";
import { moveCvForStep, revealVisaNumber, saveTravelSteps } from "./service";

/*
 * Staff actions of the medical and visa tracker: permission here and again in the service (which also audits),
 * and the switch. Each refreshes the CV page, the board and the People Portal travel page.
 */

function refresh(cvSubmissionId: string): void {
  revalidatePath(`/admin/cv-submissions/${cvSubmissionId}`);
  revalidatePath(MEDICAL_VISA_PATH);
  revalidatePath("/talent/travel");
}

export const saveTravelStepsAction = createFormAction(saveTravelStepsSchema, async (input) => {
  const ctx = await requireStaff(TRAVEL_STEPS_PERMISSION);
  await assertFeature(MEDICAL_VISA_FEATURE);
  const { changed } = await saveTravelSteps(ctx, input);
  refresh(input.cvSubmissionId);
  return ok(undefined, changed ? "Steps saved." : "Nothing changed.");
});

/** The suggested CV stage move (never automatic). */
export const moveCvForStepAction = createAction(moveCvForStepSchema, async (input) => {
  const ctx = await requireStaff("candidates.manage");
  await assertFeature(MEDICAL_VISA_FEATURE);
  await moveCvForStep(ctx, input);
  refresh(input.cvSubmissionId);
  revalidatePath("/admin/cv-submissions");
  // The same CV is listed on its poster's applicants page (as the CV page's own stage action refreshes).
  revalidatePath("/admin/requirements/posters/[id]/applicants", "page");
  return ok(undefined, "CV stage updated.");
});

/** The full visa number (logged). */
export const revealVisaNumberAction = createAction(travelStepsCvSchema, async ({ cvSubmissionId }) => {
  const ctx = await requireStaff("candidates.view_documents");
  await assertFeature(MEDICAL_VISA_FEATURE);
  const value = await revealVisaNumber(ctx, cvSubmissionId);
  return ok({ value });
});

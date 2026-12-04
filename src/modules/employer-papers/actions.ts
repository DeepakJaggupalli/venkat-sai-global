"use server";

import { revalidatePath } from "next/cache";

import { createAction, createFormAction, ok } from "@/lib/actions";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

import { employerPaperCreateSchema, employerPaperDeleteSchema, employerPaperUpdateSchema } from "./schemas";
import { addEmployerPaper, deleteEmployerPaper, updateEmployerPaper } from "./service";

/** The requirement page and the requirements table (its Papers column). The requirement id comes from the service. */
function revalidateRequirement(requirementId: string): void {
  revalidatePath(`/admin/requirements/${requirementId}`);
  revalidatePath("/admin/requirements");
}

export const addEmployerPaperAction = createFormAction(employerPaperCreateSchema, async (input) => {
  const ctx = await requireStaff("requirements.manage");
  await assertFeature("ops.employer_papers");
  const { requirementId } = await addEmployerPaper(ctx, input);
  revalidateRequirement(requirementId);
  return ok(undefined, "Paper added.");
});

export const updateEmployerPaperAction = createFormAction(employerPaperUpdateSchema, async (input) => {
  const ctx = await requireStaff("requirements.manage");
  await assertFeature("ops.employer_papers");
  const { requirementId } = await updateEmployerPaper(ctx, input);
  revalidateRequirement(requirementId);
  return ok(undefined, "Paper saved.");
});

export const deleteEmployerPaperAction = createAction(employerPaperDeleteSchema, async ({ id }) => {
  const ctx = await requireStaff("requirements.manage");
  await assertFeature("ops.employer_papers");
  const { requirementId } = await deleteEmployerPaper(ctx, id);
  revalidateRequirement(requirementId);
  return ok(undefined, "Paper deleted.");
});

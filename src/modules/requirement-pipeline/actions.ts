"use server";

import { revalidatePath } from "next/cache";

import { createFormAction, ok } from "@/lib/actions";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";
import { MEDICAL_VISA_PATH } from "@/modules/travel-steps/rules";

import { pipelineMoveSchema } from "./schemas";
import { movePipelineCard } from "./service";
import { APPLICATION_MOVE_PERMISSION, CV_MOVE_PERMISSION, PIPELINE_FEATURE, PIPELINE_MOVES_FEATURE, requirementPipelinePath } from "./stages";

/**
 * Move one card on the requirement pipeline board (confirm dialog with an optional note to the worker). Permission
 * here and again in the service, both switches, then the existing CV or application service. Refreshes the board,
 * the requirement, the record's pages and the medical and visa board.
 */
export const movePipelineCardAction = createFormAction(pipelineMoveSchema, async (input) => {
  const ctx = await requireStaff(input.kind === "cv" ? CV_MOVE_PERMISSION : APPLICATION_MOVE_PERMISSION);
  await assertFeature(PIPELINE_FEATURE, PIPELINE_MOVES_FEATURE);
  const { to } = await movePipelineCard(ctx, input);
  revalidatePath(requirementPipelinePath(input.requirementId));
  revalidatePath(`/admin/requirements/${input.requirementId}`);
  revalidatePath(MEDICAL_VISA_PATH);
  if (input.kind === "cv") {
    revalidatePath("/admin/cv-submissions");
    revalidatePath(`/admin/cv-submissions/${input.id}`);
    // The same CV is listed on its poster's applicants page (as the CV page's own stage action refreshes).
    revalidatePath("/admin/requirements/posters/[id]/applicants", "page");
  } else {
    revalidatePath("/admin/pipeline", "layout");
    revalidatePath("/employer/pipeline", "layout");
    revalidatePath("/employer/jobs", "layout");
    revalidatePath("/recruiter/submissions", "layout");
    revalidatePath("/recruiter/candidates", "layout");
    revalidatePath("/talent/applications", "layout");
  }
  return ok(undefined, `Moved to ${to}.`);
});

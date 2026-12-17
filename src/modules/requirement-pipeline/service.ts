import "server-only";

import { eq } from "drizzle-orm";

import { db } from "@/db";
import { applications, workflowStages } from "@/db/schema";
import { ActionError } from "@/lib/actions";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { setCvSubmissionStatus } from "@/modules/operations/cv-submissions";
import { asStaff } from "@/modules/recruitment/actors";
import { transitionApplication } from "@/modules/recruitment/applications";
import { resolveStage } from "@/modules/recruitment/workflow";

import { findPipelineMove } from "./queries";
import type { PipelineMoveInput } from "./schemas";
import { APPLICATION_MOVE_PERMISSION, CV_MOVE_PERMISSION, PIPELINE_STAGE_LABELS } from "./stages";

/**
 * Board moves. Nothing here writes a stage itself: the card is read again from the board as this viewer sees it
 * (so the person must be on this requirement and the move must still be the one offered), then the existing service
 * does the move with its own checks, history, audit and notifications: setCvSubmissionStatus for website CVs,
 * transitionApplication (staff actor, transition matrix) for applications.
 */
export async function movePipelineCard(ctx: StaffContext, input: PipelineMoveInput): Promise<{ to: string }> {
  if (!staffCan(ctx, input.kind === "cv" ? CV_MOVE_PERMISSION : APPLICATION_MOVE_PERMISSION)) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
  const move = await findPipelineMove(ctx, input.requirementId, input.kind, input.id);
  if (!move || move.to !== input.to) throw new ActionError("This person moved or left the board since the page was opened. Reload the page and try again.", { code: "stale" });
  const note = input.note?.trim() || undefined;

  if (move.kind === "cv") {
    await setCvSubmissionStatus(ctx, { id: move.id, status: move.status, candidateNote: note });
    return { to: PIPELINE_STAGE_LABELS[move.to] };
  }

  const [app] = await db.select({ workflowId: applications.workflowId }).from(applications).where(eq(applications.id, move.id)).limit(1);
  if (!app) throw new ActionError("This application no longer exists.", { code: "not_found" });
  const stages = await db
    .select({ id: workflowStages.id, key: workflowStages.key, category: workflowStages.category, isTerminal: workflowStages.isTerminal, isActive: workflowStages.isActive, sortOrder: workflowStages.sortOrder })
    .from(workflowStages)
    .where(eq(workflowStages.workflowId, app.workflowId));
  const target = resolveStage(stages, move.stageKey, move.category);
  if (!target) throw new ActionError(`This application's workflow has no stage for ${PIPELINE_STAGE_LABELS[move.to]}. Move it on the application page.`, { code: "invalid_state" });
  await transitionApplication(move.id, target.key, asStaff(ctx), { candidateVisibleNote: note });
  return { to: PIPELINE_STAGE_LABELS[move.to] };
}

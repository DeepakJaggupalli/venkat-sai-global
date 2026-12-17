"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { createAction, createFormAction, ok } from "@/lib/actions";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";
import { addVideoForCv, removeVideo, reviewVideo, videoShareUrl } from "@/modules/skill-videos/service";

const PATH = "/admin/skill-videos";

function refresh(cvSubmissionId?: string | null): void {
  revalidatePath(PATH);
  if (cvSubmissionId) revalidatePath(`/admin/cv-submissions/${cvSubmissionId}`);
}

/** Staff add a video link on the CV page (approved at once). */
export const addCvVideoAction = createFormAction(
  z.object({ cvSubmissionId: z.uuid(), url: z.string().trim().min(1, "Paste the video link").max(500), title: z.string().trim().min(1, "Write what the video shows").max(120), trade: z.string().trim().max(80).optional() }),
  async ({ cvSubmissionId, ...input }) => {
    const ctx = await requireStaff("candidates.manage");
    await assertFeature("ops.skill_videos");
    await addVideoForCv(ctx, cvSubmissionId, input);
    refresh(cvSubmissionId);
    return ok(undefined, "Video added.");
  },
);

export const reviewVideoAction = createAction(z.object({ id: z.uuid(), decision: z.enum(["approved", "rejected"]), cvSubmissionId: z.uuid().nullable().optional() }), async ({ id, decision, cvSubmissionId }) => {
  const ctx = await requireStaff("candidates.manage");
  await assertFeature("ops.skill_videos");
  await reviewVideo(ctx, id, decision);
  refresh(cvSubmissionId);
  return ok(undefined, decision === "approved" ? "Approved." : "Marked as not approved.");
});

export const removeVideoAction = createAction(z.object({ id: z.uuid(), cvSubmissionId: z.uuid().nullable().optional() }), async ({ id, cvSubmissionId }) => {
  const ctx = await requireStaff("candidates.manage");
  await assertFeature("ops.skill_videos");
  await removeVideo(ctx, id);
  refresh(cvSubmissionId);
  return ok(undefined, "Video removed.");
});

/** Private page with a worker's approved videos, to send to an employer. */
export const videoShareLinkAction = createAction(z.object({ kind: z.enum(["cv", "candidate"]), id: z.uuid() }), async (owner) => {
  await requireStaff("candidates.manage");
  await assertFeature("ops.skill_videos");
  const { url, expiresAt } = videoShareUrl(owner);
  return ok({ url, expiresAt: expiresAt.toISOString() });
});

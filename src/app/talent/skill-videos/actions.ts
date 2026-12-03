"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { createAction, createFormAction, ok } from "@/lib/actions";
import { assertFeature } from "@/modules/settings/feature-gate";
import { addVideoForCandidate, removeOwnVideo } from "@/modules/skill-videos/service";

import { requireOnboardedCandidate } from "../_lib/guard";

/** The worker adds a video link (waits for review by our team). */
export const addMyVideoAction = createFormAction(
  z.object({ url: z.string().trim().min(1).max(500), title: z.string().trim().min(1).max(120), trade: z.string().trim().max(80).optional() }),
  async (input) => {
    await assertFeature("ops.skill_videos");
    const { user, candidate } = await requireOnboardedCandidate();
    await addVideoForCandidate(candidate.id, user.id, input);
    revalidatePath("/talent/skill-videos");
    return ok(undefined, "Added. Our team will check it.");
  },
);

export const removeMyVideoAction = createAction(z.object({ id: z.uuid() }), async ({ id }) => {
  const { candidate } = await requireOnboardedCandidate();
  await removeOwnVideo(candidate.id, id);
  revalidatePath("/talent/skill-videos");
  return ok(undefined, "Removed.");
});

"use server";

import { revalidatePath } from "next/cache";

import { createAction, createFormAction, ok } from "@/lib/actions";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

import { storyAdminPath, STORIES_ADMIN_PATH } from "./rules";
import { storyDecisionSchema, storyIdSchema, storyPlacementSchema, storyProposeSchema, storyTypoSchema } from "./schemas";
import { decideStory, fixStoryTypos, proposeStoryWording, removeStoryPhoto, setStoryPlacement } from "./service";

/*
 * Staff actions on /admin/reviews/stories (candidates.manage here and again in the service, which also audits).
 * Each one refreshes the staff list, the story page and the public pages the story is (or was) on.
 */

function refresh(id: string, paths: string[] = []): void {
  revalidatePath(STORIES_ADMIN_PATH);
  revalidatePath(storyAdminPath(id));
  for (const path of paths) revalidatePath(path);
}

/** Approve with the pages it shows on, or reject with a private note. */
export const decideStoryAction = createFormAction(storyDecisionSchema, async (input) => {
  const ctx = await requireStaff("candidates.manage");
  await assertFeature("site.worker_stories");
  const { status, paths } = await decideStory(ctx, input);
  refresh(input.id, paths);
  return ok({ status }, status === "approved" ? "Approved. It shows on the pages you ticked." : "Rejected. The story is not shown.");
});

/** Fix typing mistakes only (the service refuses anything more). */
export const fixStoryTyposAction = createFormAction(storyTypoSchema, async (input) => {
  const ctx = await requireStaff("candidates.manage");
  await assertFeature("site.worker_stories");
  const { paths } = await fixStoryTypos(ctx, input);
  refresh(input.id, paths);
  return ok(undefined, "Spelling corrected. The card says our office corrected spelling.");
});

/** Suggest a wording change: it goes live only after the worker agrees. */
export const proposeStoryWordingAction = createFormAction(storyProposeSchema, async (input) => {
  const ctx = await requireStaff("candidates.manage");
  await assertFeature("site.worker_stories");
  const { hasAccount } = await proposeStoryWording(ctx, input);
  refresh(input.id);
  return ok(
    { hasAccount },
    hasAccount ? "Suggestion sent. The worker is asked in their account." : "Suggestion saved. Send it to the worker on WhatsApp so they can agree to it.",
  );
});

/** Where an approved story shows. */
export const setStoryPlacementAction = createFormAction(storyPlacementSchema, async (input) => {
  const ctx = await requireStaff("candidates.manage");
  await assertFeature("site.worker_stories");
  const { paths } = await setStoryPlacement(ctx, input);
  refresh(input.id, paths);
  return ok(undefined, "Pages saved.");
});

/** Remove the photo (works while the switch is off: it only removes data). */
export const removeStoryPhotoAction = createAction(storyIdSchema, async ({ id }) => {
  const ctx = await requireStaff("candidates.manage");
  const { paths } = await removeStoryPhoto(ctx, id);
  refresh(id, paths);
  return ok(undefined, "Photo removed.");
});

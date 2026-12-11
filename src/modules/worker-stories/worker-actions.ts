"use server";

import { revalidatePath } from "next/cache";

import { requireOnboardedCandidate } from "@/app/talent/_lib/guard";
import { ActionError, createFormAction, ok } from "@/lib/actions";
import { getRequestMeta } from "@/lib/request";
import { rateLimit } from "@/lib/rate-limit";
import { assertFeature } from "@/modules/settings/feature-gate";

import { checkinStoryPath, TALENT_STORY_PATH } from "./rules";
import { storyChoicesSchema, storyConfirmSchema, storyWithdrawSchema, type StoryVia } from "./schemas";
import { answerStoryWording, setStoryChoices, withdrawStory, type StoryActor } from "./worker";

/*
 * The worker's own story: change the name or photo choice, answer a suggested wording, remove it. The writer comes
 * from the session (People Portal, adults with a verified phone) or from the private check-in code, never from an id
 * in the request; the service checks the story belongs to them. Errors carry stable codes that the forms translate
 * (components/worker-stories/labels.ts). Removing a story works while the switches are off.
 */

/** Changing a story needs the stories switch and, from a check-in link, the check-in switch (People Portal: its guard). */
async function assertCanChange(via: StoryVia): Promise<void> {
  await assertFeature(...(via.via === "checkin" ? (["site.worker_stories", "ops.worker_checkins"] as const) : (["site.worker_stories"] as const)));
}

async function actorFor(via: StoryVia): Promise<{ actor: StoryActor; page: string }> {
  if (via.via === "portal") {
    const { user, gate } = await requireOnboardedCandidate();
    return { actor: { via: "portal", user, minor: gate.minor }, page: TALENT_STORY_PATH };
  }
  const { ipHash } = await getRequestMeta();
  if (ipHash && !(await rateLimit(`story:action-ip:${ipHash}`, 60, 60 * 60)).allowed) {
    throw new ActionError("You tried several times in a short time. Please wait a little.", { code: "rate_limited" });
  }
  return { actor: { via: "checkin", code: via.code }, page: checkinStoryPath(via.code) };
}

function refresh(page: string, paths: string[]): void {
  revalidatePath(page);
  for (const path of paths) revalidatePath(path);
}

/** "How my name shows" and "show my photo". */
export const setStoryChoicesAction = createFormAction(storyChoicesSchema, async (input) => {
  await assertCanChange(input);
  const { actor, page } = await actorFor(input);
  const { paths } = await setStoryChoices(actor, input);
  refresh(page, paths);
  return ok();
});

/** Agree to the office's suggested wording, or keep my own words. */
export const answerStoryWordingAction = createFormAction(storyConfirmSchema, async (input) => {
  await assertCanChange(input);
  const { actor, page } = await actorFor(input);
  const { status, paths } = await answerStoryWording(actor, input);
  refresh(page, paths);
  return ok({ status });
});

/** Remove my story: text, name and photo are erased at once (no switch check: consent can always be withdrawn). */
export const withdrawStoryAction = createFormAction(storyWithdrawSchema, async (input) => {
  const { actor, page } = await actorFor(input);
  const { paths } = await withdrawStory(actor, input);
  refresh(page, paths);
  return ok();
});

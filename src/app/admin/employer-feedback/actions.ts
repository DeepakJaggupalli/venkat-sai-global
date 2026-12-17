"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { createAction, ok } from "@/lib/actions";
import { markFeedbackSent } from "@/modules/employer-feedback/service";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

/** After sending the message to the employer: moves the request to "Sent". */
export const markFeedbackSentAction = createAction(z.object({ id: z.uuid() }), async ({ id }) => {
  const ctx = await requireStaff("candidates.manage");
  await assertFeature("ops.employer_feedback");
  await markFeedbackSent(ctx, id);
  revalidatePath("/admin/employer-feedback");
  return ok(undefined, "Marked as sent.");
});

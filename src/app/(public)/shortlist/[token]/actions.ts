"use server";

import { createFormAction, ok } from "@/lib/actions";
import { getRequestMeta } from "@/lib/request";
import { SHORTLIST_FEATURE } from "@/modules/employer-shortlists/constants";
import { answerShortlist } from "@/modules/employer-shortlists/public";
import { answerFormSchema } from "@/modules/employer-shortlists/schemas";
import { assertFeature } from "@/modules/settings/feature-gate";

/** The employer's "Send answers" (no account: the signed token in the form is the credential; rate-limited). */
export const answerShortlistAction = createFormAction(answerFormSchema, async (input) => {
  await assertFeature(SHORTLIST_FEATURE);
  const meta = await getRequestMeta();
  await answerShortlist(input, { ipHash: meta.ipHash });
  return ok(undefined, "Thank you. Your answers were sent to Venkat Sai Global. You can change them while this link works.");
});

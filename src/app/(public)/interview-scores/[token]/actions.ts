"use server";

import { createFormAction, ok } from "@/lib/actions";
import { getRequestMeta } from "@/lib/request";
import { SCORES_FEATURES } from "@/modules/interview-scores/constants";
import { saveLinkScore } from "@/modules/interview-scores/public";
import { candidateLabel, scoreSaveResult } from "@/modules/interview-scores/rules";
import { linkScoreFormSchema, type ScoreSaveResult } from "@/modules/interview-scores/schemas";
import { assertFeature } from "@/modules/settings/feature-gate";

/** The interviewer's Save / Save and next (no account: the signed token in the form is the credential; rate-limited). */
export const saveLinkScoreAction = createFormAction(linkScoreFormSchema, async (input) => {
  await assertFeature(...SCORES_FEATURES);
  const meta = await getRequestMeta();
  const saved = await saveLinkScore(input, { ipHash: meta.ipHash });
  return ok<ScoreSaveResult>(scoreSaveResult(saved, input.next), `${candidateLabel(saved.number)} saved. You can change it while this link works.`);
});

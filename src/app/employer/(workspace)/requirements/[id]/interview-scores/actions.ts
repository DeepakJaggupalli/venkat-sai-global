"use server";

import { createFormAction, ok } from "@/lib/actions";
import { requireOrgMember } from "@/modules/identity/authz";
import { PORTAL_PERMISSION, SCORES_FEATURES } from "@/modules/interview-scores/constants";
import { saveMemberScore } from "@/modules/interview-scores/public";
import { candidateLabel, scoreSaveResult } from "@/modules/interview-scores/rules";
import { portalScoreFormSchema, type ScoreSaveResult } from "@/modules/interview-scores/schemas";
import { assertFeature } from "@/modules/settings/feature-gate";

/** An Employer Portal member's Save / Save and next (the service re-checks the organisation and the sheet's state). */
export const saveMemberScoreAction = createFormAction(portalScoreFormSchema, async (input) => {
  const ctx = await requireOrgMember("employer", PORTAL_PERMISSION);
  await assertFeature(...SCORES_FEATURES);
  const saved = await saveMemberScore(ctx, input);
  return ok<ScoreSaveResult>(scoreSaveResult(saved, input.next), `${candidateLabel(saved.number)} saved. You can change it while the score sheet is open.`);
});

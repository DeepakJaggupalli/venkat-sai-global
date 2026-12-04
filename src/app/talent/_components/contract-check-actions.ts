"use server";

import { ActionError, createFormAction, ok } from "@/lib/actions";
import { portalContractAnswerSchema } from "@/modules/contract-checks/schemas";
import { answerContractCheckAsWorker } from "@/modules/contract-checks/service";
import { assertFeature } from "@/modules/settings/feature-gate";

import { requireOnboardedCandidate } from "../_lib/guard";

/**
 * The worker answers "Is your job and pay the same as your contract?" on the People Portal home. No revalidation: a
 * re-rendered home page would drop the form, and with it the thank-you line, before the worker sees it. The next
 * visit loads the new state (the page is dynamic).
 */
export const answerMyContractCheckAction = createFormAction(portalContractAnswerSchema, async (input) => {
  await assertFeature("ops.worker_checkins", "ops.contract_checks");
  const { user, gate } = await requireOnboardedCandidate();
  // Children are never placed abroad, so they are never asked (the home page hides the card too).
  if (gate.minor) throw new ActionError("This is not available for your account.", { code: "forbidden" });
  return ok(await answerContractCheckAsWorker(user, input.cvSubmissionId, { answer: input.contractMatch, comment: input.contractComment }));
});

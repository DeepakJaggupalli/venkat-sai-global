"use server";

import { ActionError, createFormAction, ok } from "@/lib/actions";
import { logger } from "@/lib/logger";
import { getRequestMeta } from "@/lib/request";
import { checkinAnswerSchema } from "@/modules/checkins/schemas";
import { answerCheckin } from "@/modules/checkins/service";
import { isContractProblem } from "@/modules/contract-checks/rules";
import { answerContractCheckByCheckin } from "@/modules/contract-checks/service";
import { assertFeature } from "@/modules/settings/feature-gate";

/** Classic and care check-ins: the service checks that the questions this check-in asks are all answered. */
export const answerCheckinAction = createFormAction(checkinAnswerSchema, async (input) => {
  await assertFeature("ops.worker_checkins");
  const meta = await getRequestMeta();
  const { reachedSafely, accommodationOk, paidOnTime, treatedWell } = input;
  const { needsHelp } = await answerCheckin(input.code, { answers: { reachedSafely, accommodationOk, paidOnTime, treatedWell }, message: input.message }, { ipHash: meta.ipHash });
  let contractProblem = false;
  let contractSaved = true;
  if (input.contractMatch) {
    try {
      ({ problem: contractProblem } = await answerContractCheckByCheckin(input.code, { answer: input.contractMatch, comment: input.contractComment }, { ipHash: meta.ipHash }));
    } catch (error) {
      // The safety answers are saved; the contract question is asked again at the next check-in. The worker still
      // sees the help box (WhatsApp, MADAD) when they said "no" or "not sure", but is not told that we will call:
      // nothing was saved and nobody was alerted.
      logger.warn("checkin: contract answer not saved", { code: error instanceof ActionError ? error.code : undefined, errorName: error instanceof Error ? error.name : typeof error });
      contractProblem = isContractProblem(input.contractMatch);
      contractSaved = false;
    }
  }
  return ok({ needsHelp, contractProblem, contractSaved });
});

"use server";

import { z } from "zod";

import { ActionError, createFormAction, ok } from "@/lib/actions";
import { logger } from "@/lib/logger";
import { getRequestMeta } from "@/lib/request";
import { answerCheckin } from "@/modules/checkins/service";
import { isContractProblem } from "@/modules/contract-checks/rules";
import { contractAnswerFields, optionalMultilineText } from "@/modules/contract-checks/schemas";
import { answerContractCheckByCheckin } from "@/modules/contract-checks/service";
import { assertFeature } from "@/modules/settings/feature-gate";

const yesNo = z.enum(["yes", "no"], { error: "Choose yes or no" });

const checkinSchema = z.object({
  code: z.string().regex(/^[0-9A-Z]{12}$/),
  reachedSafely: yesNo,
  paidOnTime: yesNo,
  treatedWell: yesNo,
  message: optionalMultilineText(2000),
  ...contractAnswerFields,
});

export const answerCheckinAction = createFormAction(checkinSchema, async (input) => {
  await assertFeature("ops.worker_checkins");
  const meta = await getRequestMeta();
  const { needsHelp } = await answerCheckin(input.code, { reachedSafely: input.reachedSafely === "yes", paidOnTime: input.paidOnTime === "yes", treatedWell: input.treatedWell === "yes", message: input.message }, { ipHash: meta.ipHash });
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

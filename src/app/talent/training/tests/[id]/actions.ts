"use server";

import { z } from "zod";

import { ActionError, createFormAction, ok } from "@/lib/actions";
import { submitAttempt, type AttemptResult } from "@/modules/online-tests/service";

import { requireConsentedCandidate } from "../../../_lib/guard";
import { assertFeature } from "@/modules/settings/feature-gate";

/** Answers arrive as q_<questionId> = option index. */
export const submitTestAction = createFormAction<z.ZodType<{ testId: string } & Record<string, unknown>>, AttemptResult>(z.object({ testId: z.uuid() }).catchall(z.unknown()) as z.ZodType<{ testId: string } & Record<string, unknown>>, async (input) => {
  await assertFeature("training.online_tests");
  const { user, candidate } = await requireConsentedCandidate();
  const answers: Record<string, number> = {};
  for (const [k, v] of Object.entries(input)) {
    const m = k.match(/^q_([0-9a-f-]{36})$/i);
    if (!m) continue;
    const n = Number(v);
    if (!Number.isInteger(n) || n < 0 || n > 5) throw new ActionError("Please answer every question.");
    answers[m[1]!] = n;
  }
  const result = await submitAttempt({ userId: user.id, candidateId: candidate.id }, input.testId, answers);
  // No revalidatePath: these pages are rendered per request, and a refresh here would replace the result on screen.
  return ok(result);
});

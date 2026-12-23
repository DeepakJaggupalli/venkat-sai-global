import { z } from "zod";

import { contractAnswerFields, optionalMultilineText } from "@/modules/contract-checks/schemas";

import type { CheckinQuestion } from "./labels";

export const CHECKIN_CODE = /^[0-9A-Z]{12}$/;

const yesNo = z.enum(["yes", "no"], { error: "Choose yes or no" });

/**
 * The check-in form (classic and care check-ins). "Reached safely" is always asked; the other questions depend on the
 * kind (labels.ts `checkinQuestions`), so they are optional here and `pickAnswers` checks them against the check-in.
 */
export const checkinAnswerSchema = z.object({
  code: z.string().regex(CHECKIN_CODE),
  reachedSafely: yesNo,
  accommodationOk: yesNo.optional(),
  paidOnTime: yesNo.optional(),
  treatedWell: yesNo.optional(),
  message: optionalMultilineText(2000),
  ...contractAnswerFields,
});
export type CheckinAnswerInput = z.infer<typeof checkinAnswerSchema>;

export type CheckinAnswers = Record<CheckinQuestion, boolean | null>;

const answer = yesNo.transform((v) => v === "yes");

/**
 * The answers to exactly the questions this check-in asks (each required; questions it does not ask are stored as
 * null). Null when an asked question has no answer.
 */
export function pickAnswers(questions: readonly CheckinQuestion[], input: Partial<Record<CheckinQuestion, "yes" | "no">>): CheckinAnswers | null {
  const shape = z.object(Object.fromEntries(questions.map((q) => [q, answer])));
  const parsed = shape.safeParse(input);
  if (!parsed.success) return null;
  const given = parsed.data as Partial<Record<CheckinQuestion, boolean>>;
  return {
    reachedSafely: given.reachedSafely ?? null,
    accommodationOk: given.accommodationOk ?? null,
    paidOnTime: given.paidOnTime ?? null,
    treatedWell: given.treatedWell ?? null,
  };
}

"use server";

import { revalidatePath } from "next/cache";

import { getLocale } from "@/i18n/server";
import { createAction, createFormAction, ok } from "@/lib/actions";
import { requireCandidate } from "@/modules/candidates/guard";
import { assertFeature } from "@/modules/settings/feature-gate";
import { WORKER_QUESTIONS_ADMIN_PATH, WORKER_QUESTIONS_PATH, WORKER_QUESTIONS_PUBLIC_PATH } from "@/modules/worker-questions/constants";
import { askQuestionSchema, questionIdSchema } from "@/modules/worker-questions/schemas";
import { askQuestion, removeMyQuestion } from "@/modules/worker-questions/service";

import { requireConsentedCandidate } from "../_lib/guard";

/**
 * "Ask a question" (age gate and guardian consent, as for every action that shares data). Asked in the portal language.
 * Results carry no English message: the forms show their own translated words.
 */
export const askQuestionAction = createFormAction(askQuestionSchema, async (input) => {
  await assertFeature("talent.worker_questions");
  const { user } = await requireConsentedCandidate();
  await askQuestion(user.id, input, await getLocale());
  revalidatePath(WORKER_QUESTIONS_PATH);
  revalidatePath(WORKER_QUESTIONS_ADMIN_PATH);
  return ok(undefined);
});

/**
 * "Remove" one of the worker's own questions. It only reduces what we keep, so it needs no age gate and works while the
 * switch is off (privacy self-service).
 */
export const removeQuestionAction = createAction(questionIdSchema, async ({ id }) => {
  const { user } = await requireCandidate();
  const result = await removeMyQuestion(user.id, id);
  revalidatePath(WORKER_QUESTIONS_PATH);
  revalidatePath(WORKER_QUESTIONS_ADMIN_PATH);
  if (result === "cleared") revalidatePath(WORKER_QUESTIONS_PUBLIC_PATH);
  return ok(undefined);
});

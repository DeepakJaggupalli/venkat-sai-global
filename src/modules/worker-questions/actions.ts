"use server";

import { revalidatePath } from "next/cache";

import { createAction, createFormAction, ok } from "@/lib/actions";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";

import { WORKER_QUESTIONS_ADMIN_PATH, WORKER_QUESTIONS_PATH, WORKER_QUESTIONS_PUBLIC_PATH, workerQuestionAdminHref } from "./constants";
import { answerQuestionSchema, publishQuestionSchema, questionIdSchema } from "./schemas";
import { answerQuestion, declineQuestion, publishQuestion, unpublishQuestion } from "./service";

/** Staff actions of /admin/questions. The worker's own actions live next to the People Portal page (age gate). */

function revalidate(id: string, opts: { website?: boolean } = {}): void {
  revalidatePath(WORKER_QUESTIONS_ADMIN_PATH);
  revalidatePath(workerQuestionAdminHref(id));
  revalidatePath(WORKER_QUESTIONS_PATH);
  if (opts.website) revalidatePath(WORKER_QUESTIONS_PUBLIC_PATH);
}

export const answerQuestionAction = createFormAction(answerQuestionSchema, async ({ id, answer }) => {
  const ctx = await requireStaff("support.manage");
  await assertFeature("ops.worker_questions");
  const { first } = await answerQuestion(ctx, id, answer);
  revalidate(id);
  return ok(undefined, first ? "Answer sent. The worker sees it in the People Portal." : "Answer updated.");
});

export const declineQuestionAction = createAction(questionIdSchema, async ({ id }) => {
  const ctx = await requireStaff("support.manage");
  await assertFeature("ops.worker_questions");
  await declineQuestion(ctx, id);
  revalidate(id);
  return ok(undefined, "Question declined. The worker is asked to contact Support.");
});

export const publishQuestionAction = createFormAction(publishQuestionSchema, async (input) => {
  const ctx = await requireStaff("content.publish");
  await assertFeature("ops.worker_questions");
  await publishQuestion(ctx, input);
  revalidate(input.id, { website: true });
  return ok(undefined, "Saved. The copy is on the website.");
});

export const unpublishQuestionAction = createAction(questionIdSchema, async ({ id }) => {
  const ctx = await requireStaff("content.publish");
  await assertFeature("ops.worker_questions");
  await unpublishQuestion(ctx, id);
  revalidate(id, { website: true });
  return ok(undefined, "Taken off the website. The copy is kept.");
});

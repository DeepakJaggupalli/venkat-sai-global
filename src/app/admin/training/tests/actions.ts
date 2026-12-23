"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { ActionError, createAction, createFormAction, ok } from "@/lib/actions";
import { f } from "@/lib/validation";
import { requireStaff } from "@/modules/identity/authz";
import { assertFeature } from "@/modules/settings/feature-gate";
import { addQuestions, createTest, deleteQuestion, setTestStatus, updateTestSettings } from "@/modules/online-tests/service";

const PATH = "/admin/training/tests";
const settings = {
  title: f.text({ max: 200, label: "Test name" }),
  instructions: f.longText(3000),
  passPercent: f.int({ min: 1, max: 100 }),
  maxAttempts: f.int({ min: 1, max: 20 }),
  completesCourse: f.bool(),
};

export const createTestAction = createFormAction(z.object({ courseId: f.uuid(), ...settings }), async ({ courseId, ...input }) => {
  const ctx = await requireStaff("training.manage");
  await assertFeature("admin.training");
  const row = await createTest(ctx, courseId, input);
  revalidatePath(PATH);
  return ok({ id: row.id }, "Test created. Now add the questions.");
});

export const updateTestAction = createFormAction(z.object({ testId: f.uuid(), ...settings }), async ({ testId, ...input }) => {
  const ctx = await requireStaff("training.manage");
  await assertFeature("admin.training");
  await updateTestSettings(ctx, testId, input);
  revalidatePath(`${PATH}/${testId}`);
  return ok(undefined, "Saved.");
});

export const addQuestionsAction = createFormAction(z.object({ testId: f.uuid(), questions: f.text({ max: 100_000, label: "Questions" }) }), async ({ testId, questions }) => {
  const ctx = await requireStaff("training.manage");
  await assertFeature("admin.training");
  const { added, errors } = await addQuestions(ctx, testId, questions);
  revalidatePath(`${PATH}/${testId}`);
  if (!added) throw new ActionError(errors[0] ?? "No questions found.");
  return ok(undefined, errors.length ? `${added} added. Not added: ${errors.slice(0, 3).join("; ")}` : `${added} question(s) added.`);
});

export const deleteQuestionAction = createAction(z.object({ questionId: z.uuid(), testId: z.uuid() }), async ({ questionId, testId }) => {
  const ctx = await requireStaff("training.manage");
  await assertFeature("admin.training");
  await deleteQuestion(ctx, questionId);
  revalidatePath(`${PATH}/${testId}`);
  return ok(undefined, "Question deleted.");
});

export const setTestStatusAction = createAction(z.object({ testId: z.uuid(), status: z.enum(["draft", "published", "archived"]) }), async ({ testId, status }) => {
  const ctx = await requireStaff("training.manage");
  await assertFeature("admin.training");
  await setTestStatus(ctx, testId, status);
  revalidatePath(PATH);
  revalidatePath(`${PATH}/${testId}`);
  return ok(undefined, status === "published" ? "Published. Enrolled learners can take it now." : status === "draft" ? "Hidden from learners." : "Archived.");
});

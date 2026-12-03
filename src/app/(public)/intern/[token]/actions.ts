"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";

import { createFormAction, ok } from "@/lib/actions";
import { f } from "@/lib/validation";
import { submitTask } from "@/modules/documents/service";
import { assertFeature } from "@/modules/settings/feature-gate";

/** An intern sends work for one task from their private task page (the token is the access). */
export const submitTaskAction = createFormAction(z.object({ token: z.string().min(10).max(500), taskId: f.uuid(), answer: f.longText(10_000), link: z.string().trim().max(1000).pipe(z.url("Paste a full link starting with https://")).optional() }), async ({ token, taskId, answer, link }) => {
  await assertFeature("training.intern_tasks");
  await submitTask(token, { taskId, answer, link });
  revalidatePath(`/intern/${token}`);
  return ok(undefined, "Sent. We will review it soon.");
});

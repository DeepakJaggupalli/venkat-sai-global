"use server";

import { z } from "zod";

import { createFormAction, ok } from "@/lib/actions";
import { getRequestMeta } from "@/lib/request";
import { answerFeedback } from "@/modules/employer-feedback/service";
import { assertFeature } from "@/modules/settings/feature-gate";

const rating = z.coerce.number({ error: "Choose a rating" }).int().min(1, "Choose a rating").max(5, "Choose a rating");

export const answerFeedbackAction = createFormAction(
  z.object({
    code: z.string().regex(/^[0-9A-Z]{12}$/),
    workQuality: rating,
    conduct: rating,
    wouldRehire: z.enum(["yes", "no"], { error: "Choose yes or no" }),
    comments: z.string().trim().max(1500).optional(),
    respondentName: z.string().trim().max(120).optional(),
    respondentRole: z.string().trim().max(120).optional(),
  }),
  async (input) => {
    await assertFeature("ops.employer_feedback");
    const meta = await getRequestMeta();
    await answerFeedback(input.code, { ...input, wouldRehire: input.wouldRehire === "yes" }, { ipHash: meta.ipHash });
    return ok(undefined, "Thank you for your feedback.");
  },
);

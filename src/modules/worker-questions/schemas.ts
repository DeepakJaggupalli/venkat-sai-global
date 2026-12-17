/**
 * zod schemas of the worker questions (client-safe, no server imports): the worker's ask form, the staff answer and
 * publish forms, and the queue's search params.
 */
import { z } from "zod";

import {
  WORKER_ANSWER_MAX,
  WORKER_PUBLIC_ANSWER_MAX,
  WORKER_PUBLIC_QUESTION_MAX,
  WORKER_QUESTION_MAX,
  WORKER_QUESTION_TOPICS,
  WORKER_QUESTION_TRANSLATION_LOCALES,
} from "@/db/schema/worker-questions";
import { f } from "@/lib/validation";

import { LOCALE_NAMES, QUEUE_TABS } from "./constants";

/** People Portal: a general question (the worker sees translated errors, mapped by field in the form). */
export const askQuestionSchema = z.object({
  topic: f.enumOf(WORKER_QUESTION_TOPICS, "Choose a topic"),
  question: f.text({ max: WORKER_QUESTION_MAX, label: "Your question" }),
});
export type AskQuestionInput = z.output<typeof askQuestionSchema>;

export const questionIdSchema = z.object({ id: z.uuid() });

/** Private answer shown to the worker (plain text, any language). */
export const answerQuestionSchema = z.object({
  id: f.uuid(),
  answer: f.text({ max: WORKER_ANSWER_MAX, label: "Answer" }),
});

/**
 * Public copy for /faqs/workers: English question and answer, optional Hindi and Telugu (both texts or none per
 * language), and the tick that names, numbers and personal details were removed.
 */
export const publishQuestionSchema = z
  .object({
    id: f.uuid(),
    publicQuestion: f.text({ max: WORKER_PUBLIC_QUESTION_MAX, label: "Public question" }),
    publicAnswer: f.text({ max: WORKER_PUBLIC_ANSWER_MAX, label: "Public answer" }),
    hiQuestion: f.optionalText(WORKER_PUBLIC_QUESTION_MAX),
    hiAnswer: f.optionalText(WORKER_PUBLIC_ANSWER_MAX),
    teQuestion: f.optionalText(WORKER_PUBLIC_QUESTION_MAX),
    teAnswer: f.optionalText(WORKER_PUBLIC_ANSWER_MAX),
    detailsRemoved: f.bool(),
  })
  .superRefine((v, ctx) => {
    if (!v.detailsRemoved) ctx.addIssue({ code: "custom", path: ["detailsRemoved"], message: "Tick this once the copy has no names, numbers or personal details" });
    for (const locale of WORKER_QUESTION_TRANSLATION_LOCALES) {
      const question = v[`${locale}Question`];
      const answer = v[`${locale}Answer`];
      if (question && !answer) ctx.addIssue({ code: "custom", path: [`${locale}Answer`], message: `Add the ${LOCALE_NAMES[locale]} answer too, or clear the ${LOCALE_NAMES[locale]} question` });
      if (answer && !question) ctx.addIssue({ code: "custom", path: [`${locale}Question`], message: `Add the ${LOCALE_NAMES[locale]} question too, or clear the ${LOCALE_NAMES[locale]} answer` });
    }
  });
export type PublishQuestionInput = z.output<typeof publishQuestionSchema>;

/** ?tab= and ?topic= on /admin/questions (anything else falls back to the default). */
export const queueTabParamSchema = z.enum(QUEUE_TABS);
export const topicParamSchema = z.enum(WORKER_QUESTION_TOPICS);

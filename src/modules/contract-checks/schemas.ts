/**
 * Contract check forms (client-safe zod schemas). The worker's comment is optional, trimmed and capped at 1000
 * characters (the database checks the same limit).
 */
import { z } from "zod";

import { f } from "@/lib/validation";

import { CONTRACT_ANSWER_VALUES, CONTRACT_OUTCOME_VALUES } from "./rules";

/**
 * A browser counts a line break in a textarea as one character for `maxLength` but sends it as CRLF, so a comment
 * that fits the box could fail the server's limit. Line breaks become LF before the length is checked.
 */
const unifyLineBreaks = (value: unknown) => (typeof value === "string" ? value.replace(/\r\n?/g, "\n") : value);

/** Optional textarea text (trimmed; blank is undefined) of at most `max` characters, counted as the browser does. */
export const optionalMultilineText = (max: number) => z.preprocess(unifyLineBreaks, f.optionalText(max));

/** Spread into the public check-in form schema: the question is only shown until the worker has answered it. */
export const contractAnswerFields = {
  contractMatch: z.enum(CONTRACT_ANSWER_VALUES).optional(),
  contractComment: optionalMultilineText(1000),
};

/** People Portal home: the worker answers for one of their own departed CVs. */
export const portalContractAnswerSchema = z.object({
  cvSubmissionId: f.uuid(),
  contractMatch: f.enumOf(CONTRACT_ANSWER_VALUES, "Choose an answer"),
  contractComment: optionalMultilineText(1000),
});

/** Staff record what the worker said on a call or on WhatsApp. */
export const staffContractAnswerSchema = z.object({
  cvSubmissionId: f.uuid(),
  answer: f.enumOf(CONTRACT_ANSWER_VALUES, "Choose what the worker said"),
  comment: optionalMultilineText(1000),
});

export const resolveContractCheckSchema = z.object({
  id: f.uuid(),
  outcome: f.enumOf(CONTRACT_OUTCOME_VALUES, "Choose what you found"),
  note: z.preprocess(unifyLineBreaks, f.text({ max: 1000, label: "What you did" })),
});

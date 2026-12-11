/**
 * Monthly salary check forms (client-safe zod schemas). The worker's note is optional, trimmed and capped at 500
 * characters counted as the browser does (the database checks the same limit). A month is posted as "YYYY-MM" and
 * becomes the column value "YYYY-MM-01".
 */
import { z } from "zod";

import { LOCALES } from "@/i18n/config";
import { optionalMultilineText } from "@/modules/contract-checks/schemas";
import { f } from "@/lib/validation";

import { COMMENT_MAX, fromMonthParam, SALARY_ANSWER_VALUES, SALARY_OUTCOME_VALUES, SALARY_TABS, STAFF_NOTE_MAX } from "./rules";

const month = z
  .string({ error: "Choose a month" })
  .transform((value, ctx) => {
    const parsed = fromMonthParam(value);
    if (!parsed) ctx.addIssue({ code: "custom", message: "Choose a month" });
    return parsed ?? "";
  });

const salaryAnswer = f.enumOf(SALARY_ANSWER_VALUES, "Choose an answer");

/** The worker's private salary page (/checkin/<code>/salary). The CV is always found from the check-in code. */
export const linkSalaryAnswerSchema = z.object({
  code: z.string().regex(/^[0-9A-Z]{12}$/),
  month,
  salaryAnswer,
  salaryComment: optionalMultilineText(COMMENT_MAX),
  lang: z.enum(LOCALES).optional().catch(undefined),
});
export type LinkSalaryAnswerInput = z.infer<typeof linkSalaryAnswerSchema>;

/** People Portal home: the worker answers for one of their own departed CVs (checked against the verified phone). */
export const portalSalaryAnswerSchema = z.object({
  cvSubmissionId: f.uuid(),
  month,
  salaryAnswer,
  salaryComment: optionalMultilineText(COMMENT_MAX),
});
export type PortalSalaryAnswerInput = z.infer<typeof portalSalaryAnswerSchema>;

/** Staff record what the worker said on a call or on WhatsApp. */
export const staffSalaryAnswerSchema = z.object({
  id: f.uuid(),
  answer: f.enumOf(SALARY_ANSWER_VALUES, "Choose what the worker said"),
  comment: optionalMultilineText(COMMENT_MAX),
});
export type StaffSalaryAnswerInput = z.infer<typeof staffSalaryAnswerSchema>;

export const resolveSalaryCheckSchema = z.object({
  id: f.uuid(),
  outcome: f.enumOf(SALARY_OUTCOME_VALUES, "Choose what you found"),
  note: z.preprocess((value) => (typeof value === "string" ? value.replace(/\r\n?/g, "\n") : value), f.text({ max: STAFF_NOTE_MAX, label: "What you did" })),
});
export type ResolveSalaryCheckInput = z.infer<typeof resolveSalaryCheckSchema>;

/** The queue's search params: an unknown tab falls back to the default, a bad employer id is ignored. */
export const salaryListQuerySchema = z.object({
  show: z.enum(SALARY_TABS).optional().catch(undefined),
  org: z.uuid().optional().catch(undefined),
});
export type SalaryListQuery = z.infer<typeof salaryListQuerySchema>;

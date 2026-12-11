/**
 * Score-sheet forms (client-safe zod). Each criterion's 1 to 5 radio group posts as `score_<key>`; the schemas collect
 * them into `scores` and report problems on the same `score_<key>` name, so FormErrorAlert can move focus to the
 * group. Whether a key belongs to the sheet, and whether a decision has every score, is checked by the service against
 * the sheet's own criteria (rules.validateScores). Length limits mirror the CHECK constraints.
 */
import { z } from "zod";

import { f } from "@/lib/validation";

import { DECISION_VALUES, MAX_CRITERIA, MAX_NUMBER, SCORE_LIMITS } from "./constants";
import { criteriaProblems, scoreField } from "./rules";

const SCORE_PREFIX = "score_";
const KEY = /^[a-z][a-z0-9_]{0,39}$/;

const criterionSchema = z.object({ key: z.string().trim().regex(KEY, "Choose criteria from the list"), label: z.string().trim().max(SCORE_LIMITS.criterionLabel * 2) });

export const criteriaFormSchema = z.object({
  slotId: f.uuid(),
  criteria: z
    .array(criterionSchema, { error: "Choose at least one thing to score" })
    .max(MAX_CRITERIA * 2, `Choose up to ${MAX_CRITERIA} things to score`)
    .superRefine((list, ctx) => {
      for (const message of criteriaProblems(list)) ctx.addIssue({ code: "custom", message });
    }),
});
export type CriteriaFormInput = z.output<typeof criteriaFormSchema>;

/** `score_trade_skill: "4"` → `scores.trade_skill = 4` (other fields untouched). */
function collectScores(raw: unknown): unknown {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
  const scores: Record<string, unknown> = {};
  const rest: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (!key.startsWith(SCORE_PREFIX)) rest[key] = value;
    else if (value !== undefined) scores[key.slice(SCORE_PREFIX.length)] = typeof value === "string" && /^\d+$/.test(value) ? Number(value) : value;
  }
  return { ...rest, scores: { ...((rest.scores as Record<string, unknown> | undefined) ?? {}), ...scores } };
}

const baseFields = {
  number: f.int({ min: 1, max: MAX_NUMBER }),
  scores: z.record(z.string(), z.unknown()),
  decision: f.enumOf(DECISION_VALUES, "Choose Selected, Hold or Not selected").optional(),
  note: z.string().trim().max(SCORE_LIMITS.note, `Use up to ${SCORE_LIMITS.note} characters`).optional(),
  interviewerName: z.string().trim().max(SCORE_LIMITS.interviewer, `Use up to ${SCORE_LIMITS.interviewer} characters`).optional(),
  /** When the sheet was last saved as the form saw it (ISO), or empty: a different value means someone else saved. */
  expectedScoredAt: z.iso.datetime({ error: "Reload the page and try again" }).optional(),
  /** "Save and next". */
  next: f.bool(),
};

/** Keys and values of the collected scores: known-looking keys, at most MAX_CRITERIA, whole numbers 1 to 5. */
function checkScores(value: { scores?: unknown }, ctx: z.RefinementCtx): void {
  const entries = Object.entries((value.scores ?? {}) as Record<string, unknown>);
  if (entries.length > MAX_CRITERIA) ctx.addIssue({ code: "custom", path: ["_form"], message: "Reload the page and score again." });
  for (const [key, score] of entries) {
    if (!KEY.test(key)) ctx.addIssue({ code: "custom", path: ["_form"], message: "Reload the page and score again." });
    else if (typeof score !== "number" || !Number.isInteger(score) || score < 1 || score > 5) ctx.addIssue({ code: "custom", path: [scoreField(key)], message: "Choose a score from 1 to 5" });
  }
}

function scoreForm<T extends z.ZodRawShape>(extra: T) {
  return z.preprocess(collectScores, z.object({ ...baseFields, ...extra }).superRefine(checkScores));
}

/** The employer's private link: the signed token in the form is the credential; their name is asked for. */
export const linkScoreFormSchema = scoreForm({
  token: z.string().trim().min(16, "Reload the page and try again").max(512, "Reload the page and try again"),
  interviewerName: z.string({ error: "Write your name" }).trim().min(1, "Write your name").max(SCORE_LIMITS.interviewer, `Use up to ${SCORE_LIMITS.interviewer} characters`),
});
/** An Employer Portal member (their account name is used when they leave the name empty). */
export const portalScoreFormSchema = scoreForm({ sheetId: f.uuid() });
/** Staff typing in a paper sheet. */
export const staffScoreFormSchema = scoreForm({ sheetId: f.uuid() });

export type ScoreFormInput = z.output<typeof portalScoreFormSchema>;
export type LinkScoreFormInput = z.output<typeof linkScoreFormSchema>;

export const slotIdSchema = z.object({ slotId: f.uuid() });
export const sheetIdSchema = z.object({ sheetId: f.uuid() });
/** `decision` is the one staff saw on the Apply button: the service refuses when the employer has changed it since. */
export const applyDecisionSchema = z.object({ scoreId: f.uuid(), decision: f.enumOf(DECISION_VALUES, "Reload the page and try again"), moveCv: z.boolean() });
export type ApplyDecisionInput = z.output<typeof applyDecisionSchema>;

/** What every score save returns: the new save time (the form's next `expectedScoredAt`) and where to go next. */
export type ScoreSaveResult = { scoredAt: string; goTo: number | "list" | null };

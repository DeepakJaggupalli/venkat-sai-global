/**
 * Shortlist forms (client-safe zod). Empty inputs arrive as undefined (formDataToObject), so an update with an empty
 * optional field clears it. Length limits mirror the CHECK constraints, which stay the safety net. Texts the employer
 * reads (title, message, trade, experience, assessment) refuse an email address or a phone number.
 */
import { z } from "zod";

import { f } from "@/lib/validation";

import { CONSENT_METHOD_VALUES, DECISION_VALUES, DETAIL_LEVEL_VALUES, LINK_DAY_OPTIONS, MAX_ITEMS, MAX_NUMBER, SHORTLIST_LIMITS as L } from "./constants";
import { contactDetailIn } from "./rules";

const CONTACT_MESSAGES = {
  email: "Remove the email address: the employer reads this",
  phone: "Remove the phone number: the employer reads this",
} as const;

/** Trimmed text up to `max` characters without contact details. */
function employerText(max: number) {
  return z
    .string()
    .trim()
    .max(max, `Use up to ${max} characters`)
    .superRefine((value, ctx) => {
      const found = contactDetailIn(value);
      if (found) ctx.addIssue({ code: "custom", message: CONTACT_MESSAGES[found] });
    });
}

const requiredEmployerText = (max: number, message: string) => z.string({ error: message }).trim().min(1, message).pipe(employerText(max));

const title = requiredEmployerText(L.title, "Write a name for this shortlist, e.g. TIG welders, first batch");
const messageToEmployer = employerText(L.message).optional();

export const createShortlistSchema = z.object({ requirementId: f.uuid(), title, messageToEmployer });
export const shortlistUpdateSchema = z.object({ id: f.uuid(), title, messageToEmployer });

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PERSON_KEY = /^(cv|profile):([0-9a-f-]{36})$/i;

export type PersonKind = "cv" | "profile";
export type PersonRef = { kind: PersonKind; id: string };

/** "cv:<uuid>" / "profile:<uuid>" → the person, or null. */
export function parsePersonKey(key: string): PersonRef | null {
  const m = PERSON_KEY.exec(key.trim());
  if (!m || !UUID.test(m[2]!)) return null;
  return { kind: m[1]!.toLowerCase() as PersonKind, id: m[2]!.toLowerCase() };
}

export function personKey(ref: PersonRef): string {
  return `${ref.kind}:${ref.id}`;
}

export const addPeopleSchema = z.object({
  shortlistId: f.uuid(),
  people: z.preprocess(
    (v) => (v === undefined ? [] : Array.isArray(v) ? v : [v]),
    z
      .array(z.string().trim().refine((v) => parsePersonKey(v) !== null, "Choose people from the list"))
      .min(1, "Tick at least one person")
      .max(MAX_ITEMS, `Up to ${MAX_ITEMS} people at a time`),
  ),
});

export const itemUpdateSchema = z.object({
  id: f.uuid(),
  trade: requiredEmployerText(L.trade, "Write the trade, e.g. TIG welder"),
  experienceSummary: employerText(L.experience).optional(),
  assessmentNote: employerText(L.assessment).optional(),
  includeDocuments: f.bool(),
});

export const consentSchema = z.object({ id: f.uuid(), method: f.enumOf(CONSENT_METHOD_VALUES, "Choose how the worker agreed") });

export const cvCopySchema = z.object({
  id: f.uuid(),
  fileId: z.uuid({ error: "Upload the CV copy: a PDF or photo, up to 4 MB" }),
  checked: f.bool().refine((v) => v, "Tick to confirm that the copy has no phone number, email, home address or passport number"),
});

export const itemIdSchema = z.object({ id: f.uuid() });
export const shortlistIdSchema = z.object({ id: f.uuid() });

const days = z.coerce
  .number({ error: "Choose how long the link works" })
  .int("Choose how long the link works")
  .refine((d) => (LINK_DAY_OPTIONS as readonly number[]).includes(d), "Choose how long the link works");

export const shareSchema = z.object({ id: f.uuid(), days, detailLevel: f.enumOf(DETAIL_LEVEL_VALUES, "Choose what the employer sees") });
export const extendSchema = z.object({ id: f.uuid(), days });

/** The builder's search box (GET ?q=). */
export const pickerSearchSchema = z.object({ q: z.string().trim().max(L.search).optional().catch(undefined) });

// ---------------------------------------------------------------------------------------------------------------------
// The employer's answers
// ---------------------------------------------------------------------------------------------------------------------

const respondent = z.string().trim().max(L.respondent, `Use up to ${L.respondent} characters`).optional();

const answer = z.object({
  number: z.number().int().min(1).max(MAX_NUMBER),
  decision: z.enum(DECISION_VALUES).optional(),
  note: z.string().trim().max(L.note, `Use up to ${L.note} characters`).optional(),
});

/** One "Send answers": the token, who answered (optional) and a decision (and optional note) per candidate. */
export const answerSchema = z
  .object({
    token: z.string().min(1).max(L.token),
    respondentName: respondent,
    respondentRole: respondent,
    answers: z.array(answer).max(MAX_ITEMS, `Up to ${MAX_ITEMS} answers`),
  })
  .superRefine((v, ctx) => {
    const seen = new Set<number>();
    for (const a of v.answers) {
      if (seen.has(a.number)) ctx.addIssue({ code: "custom", path: ["answers"], message: `Candidate ${a.number} is listed twice` });
      seen.add(a.number);
      if (a.note && !a.decision) ctx.addIssue({ code: "custom", path: [`decision_${a.number}`], message: "Choose Interview, Maybe or Not suitable, or clear the note" });
    }
    if (!v.answers.some((a) => a.decision)) ctx.addIssue({ code: "custom", path: ["answers"], message: "Choose Interview, Maybe or Not suitable for at least one candidate" });
  });

export type AnswerInput = z.output<typeof answerSchema>;

const ANSWER_FIELD = /^(decision|note)_(\d{1,3})$/;

/**
 * The page's form posts `decision_<N>` radios and `note_<N>` boxes per candidate (works before the page is interactive):
 * gather them into `answers`. Other keys pass through; the field names are limited to "Candidate 1" to "Candidate 999".
 */
export function collectAnswerFields(raw: unknown): unknown {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return raw;
  const byNumber = new Map<number, { number: number; decision?: unknown; note?: unknown }>();
  const rest: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const m = ANSWER_FIELD.exec(key);
    if (!m) {
      rest[key] = value;
      continue;
    }
    if (value === undefined) continue;
    const number = Number(m[2]);
    const entry = byNumber.get(number) ?? { number };
    entry[m[1] as "decision" | "note"] = value;
    byNumber.set(number, entry);
  }
  return { ...rest, answers: [...byNumber.values()].sort((a, b) => a.number - b.number) };
}

export const answerFormSchema = z.preprocess(collectAnswerFields, answerSchema);

export type ShareInput = z.output<typeof shareSchema>;
export type ItemUpdateInput = z.output<typeof itemUpdateSchema>;
export type CreateShortlistInput = z.output<typeof createShortlistSchema>;
export type ShortlistUpdateInput = z.output<typeof shortlistUpdateSchema>;

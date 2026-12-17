import { z } from "zod";

import type { FeatureKey } from "@/config/features";
import { CUSTOM_FIELD_FORMS, CUSTOM_FIELD_KINDS, type CustomFieldAnswers, type CustomFieldForm, type CustomFieldKind } from "@/db/schema/form-custom-fields";
import { f, isCalendarDay } from "@/lib/validation";

/**
 * Extra questions on public forms (client-safe): the admin field definition schemas and the answer checker shared by
 * the public forms (in the browser, before sending) and the server (readCustomAnswers, the source of truth).
 */

export const CUSTOM_FIELD_FORM_LABELS: Record<CustomFieldForm, string> = {
  cv: "Send your CV",
  requirement: "Request workers",
  callback: "Request a call back",
};

export const CUSTOM_FIELD_KIND_LABELS: Record<CustomFieldKind, string> = {
  text: "Text",
  number: "Number",
  choice: "Choice (pick one)",
  date: "Date",
  yes_no: "Yes or no",
};

export const CUSTOM_FIELD_KIND_HINTS: Record<CustomFieldKind, string> = {
  text: "A short typed answer, up to 500 characters.",
  number: "A number, for example years of experience or a shoe size.",
  choice: "One answer from a list you type (2 to 20 options work best).",
  date: "A calendar date, for example when the person can travel.",
  yes_no: "Yes or No.",
};

/** The switch of each form's extra questions (each also needs the form's own switch: parents in feature-meta). */
export const CUSTOM_FIELD_SWITCHES: Record<CustomFieldForm, FeatureKey> = {
  cv: "forms.custom_fields_cv",
  requirement: "forms.custom_fields_requirement",
  callback: "forms.custom_fields_callback",
};

/** Worker-facing forms in English, Hindi and Telugu (the others are English pages). */
export const TRANSLATED_FORMS: readonly CustomFieldForm[] = ["callback"];

export const CUSTOM_TEXT_MAX = 500;
export const CUSTOM_NUMBER_LIMIT = 1_000_000_000;
export const CUSTOM_OPTIONS_MAX = 20;
export const CUSTOM_LABEL_MAX = 120;
export const CUSTOM_HELP_MAX = 300;
export const CUSTOM_OPTION_LABEL_MAX = 80;
export const CUSTOM_OPTION_VALUE_RE = /^[a-z0-9_]{1,40}$/;

/** Words that point at questions we never ask on a public form (identity numbers, sensitive categories). */
export const BLOCKED_FIELD_WORDS = ["passport", "aadhaar", "aadhar", "religion", "caste"] as const;

export function blockedWordIn(...texts: (string | null | undefined)[]): string | null {
  const joined = texts.filter(Boolean).join(" ").toLowerCase();
  return BLOCKED_FIELD_WORDS.find((word) => joined.includes(word)) ?? null;
}

export function isCustomFieldForm(value: string | null | undefined): value is CustomFieldForm {
  return (CUSTOM_FIELD_FORMS as readonly string[]).includes(value ?? "");
}

/** Input name of a field on a public form. */
export function customFieldName(key: string): string {
  return `cf_${key}`;
}

/** One question as a public form shows it: labels already in the page language. */
export type CustomFieldView = {
  key: string;
  kind: CustomFieldKind;
  label: string;
  help: string | null;
  required: boolean;
  options: { value: string; label: string }[];
};

/** Shared words of the extra questions in the page language (form-fields namespace). */
export type CustomFieldWords = {
  optional: string;
  choose: string;
  yes: string;
  no: string;
  required: string;
  number: string;
  choice: string;
  date: string;
  tooLong: string;
  /** Form-level message when an answer needs fixing. */
  check: string;
};

/** Props of the CustomFields block on a public form. */
export type CustomFieldsProps = { fields: CustomFieldView[]; words: CustomFieldWords };

type AnswerField = Pick<CustomFieldView, "key" | "kind" | "required" | "options">;
type AnswerValue = CustomFieldAnswers[string];

function answerSchema(field: AnswerField, words: CustomFieldWords): z.ZodType<AnswerValue | undefined> {
  return z.unknown().transform((raw, ctx): AnswerValue | undefined => {
    const value = typeof raw === "string" ? raw.trim() : "";
    const fail = (message: string) => {
      ctx.addIssue({ code: "custom", message });
      return z.NEVER;
    };
    if (!value) return field.required ? fail(words.required) : undefined;
    switch (field.kind) {
      case "text":
        return value.length > CUSTOM_TEXT_MAX ? fail(words.tooLong) : value;
      case "number": {
        const digits = value.replace(/[\s,]/g, "");
        const number = digits ? Number(digits) : Number.NaN;
        return Number.isFinite(number) && Math.abs(number) <= CUSTOM_NUMBER_LIMIT ? number : fail(words.number);
      }
      case "choice":
        return field.options.some((o) => o.value === value) ? value : fail(words.choice);
      case "date":
        return /^\d{4}-\d{2}-\d{2}$/.test(value) && isCalendarDay(value) ? value : fail(words.date);
      case "yes_no":
        return value === "yes" ? true : value === "no" ? false : fail(words.choice);
    }
  });
}

/**
 * Checks the `cf_<key>` inputs of a form against its fields: text up to 500 characters, numbers within ±1e9, a choice
 * among the options, dates as YYYY-MM-DD, yes/no as true/false; required fields must be answered. Unknown inputs are
 * ignored. Output: the answers by field key (unanswered optional fields left out).
 */
export function answerSchemaFor(fields: readonly AnswerField[], words: CustomFieldWords) {
  const shape: Record<string, z.ZodType<AnswerValue | undefined>> = {};
  for (const field of fields) shape[customFieldName(field.key)] = answerSchema(field, words);
  return z.object(shape).transform((raw): CustomFieldAnswers => {
    const answers: CustomFieldAnswers = {};
    for (const field of fields) {
      const value = raw[customFieldName(field.key)];
      if (value !== undefined) answers[field.key] = value;
    }
    return answers;
  });
}

// ---------------------------------------------------------------------------------------------------------------
// Admin: field definitions (Settings, Form fields)

const optionalWording = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max} characters`)
    .optional()
    .transform((v) => v || undefined);

export const fieldOptionSchema = z.object({
  /** Kept for existing options (answers store it); new options get one from the English label. */
  value: z.string().regex(CUSTOM_OPTION_VALUE_RE).optional().catch(undefined),
  label: z.string({ error: "Type the option" }).trim().min(1, "Type every option, or remove the empty one").max(CUSTOM_OPTION_LABEL_MAX, `Keep options under ${CUSTOM_OPTION_LABEL_MAX} characters`),
  labelHi: optionalWording(CUSTOM_OPTION_LABEL_MAX),
  labelTe: optionalWording(CUSTOM_OPTION_LABEL_MAX),
});
export type FieldOptionInput = z.output<typeof fieldOptionSchema>;

const fieldWordingSchema = z.object({
  label: z.string({ error: "Type the question" }).trim().min(1, "Type the question").max(CUSTOM_LABEL_MAX, `Keep the question under ${CUSTOM_LABEL_MAX} characters`),
  labelHi: f.optionalText(CUSTOM_LABEL_MAX),
  labelTe: f.optionalText(CUSTOM_LABEL_MAX),
  help: f.optionalText(CUSTOM_HELP_MAX),
  helpHi: f.optionalText(CUSTOM_HELP_MAX),
  helpTe: f.optionalText(CUSTOM_HELP_MAX),
  required: f.bool(),
  showInExport: f.bool(),
  options: z.array(fieldOptionSchema).max(CUSTOM_OPTIONS_MAX, `At most ${CUSTOM_OPTIONS_MAX} options`).default([]),
});

type Wording = z.output<typeof fieldWordingSchema>;

/** Blocks questions about passports, Aadhaar, religion or caste, and repeated option names. */
function checkWording(value: Wording, ctx: z.RefinementCtx): void {
  const word = blockedWordIn(value.label, value.help, value.labelHi, value.labelTe, value.helpHi, value.helpTe);
  if (word) ctx.addIssue({ code: "custom", path: ["label"], message: `Questions about "${word}" are not allowed on public forms` });
  const optionWord = blockedWordIn(...value.options.flatMap((o) => [o.label, o.labelHi, o.labelTe]));
  if (optionWord) ctx.addIssue({ code: "custom", path: ["options"], message: `Options about "${optionWord}" are not allowed on public forms` });
  const labels = value.options.map((o) => o.label.toLowerCase());
  if (new Set(labels).size !== labels.length) ctx.addIssue({ code: "custom", path: ["options"], message: "Each option needs a different name" });
}

export const createFieldSchema = fieldWordingSchema
  .extend({
    form: f.enumOf(CUSTOM_FIELD_FORMS, "Choose a form"),
    kind: f.enumOf(CUSTOM_FIELD_KINDS, "Choose the kind of answer"),
  })
  .superRefine((value, ctx) => {
    checkWording(value, ctx);
    if (value.kind === "choice" && value.options.length === 0) ctx.addIssue({ code: "custom", path: ["options"], message: "Add at least one option" });
  });
export type CreateFieldInput = z.output<typeof createFieldSchema>;

/** Key and kind never change once a field exists (answers use them). */
export const updateFieldSchema = fieldWordingSchema.extend({ id: f.uuid() }).superRefine(checkWording);
export type UpdateFieldInput = z.output<typeof updateFieldSchema>;

export const fieldIdSchema = z.object({ id: f.uuid() });

export const moveFieldSchema = z.object({ id: f.uuid(), direction: z.enum(["up", "down"]) });
export type MoveFieldInput = z.output<typeof moveFieldSchema>;

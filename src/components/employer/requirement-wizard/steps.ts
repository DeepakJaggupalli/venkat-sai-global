/**
 * Steps of the guided "Post a requirement" form (client-safe, pure). Validation reuses the requirement schemas of the
 * operations module field by field; the server still validates the whole requirement on every save.
 */
import type { z } from "zod";

import type { FieldErrors } from "@/lib/actions";
import { employerRequirementSchema, isJoiningDateAcceptable, requirementLineSchema } from "@/modules/operations/schemas";

import { serializeLines, type RequirementLineDraft } from "../requirement-lines-data";

export const WIZARD_STEPS = [
  { id: "job", title: "Job and trade", hint: "What the work is and which trades you need." },
  { id: "workers", title: "Number of workers", hint: "How many people per trade and when they should join." },
  { id: "place", title: "Country and city", hint: "Where the people will work." },
  { id: "pay", title: "Salary and benefits", hint: "Pay per trade in its own currency, and what you provide." },
  { id: "living", title: "Accommodation, food and transport", hint: "Living conditions and working hours." },
  { id: "contract", title: "Contract length", hint: "How long the contract runs." },
  { id: "interview", title: "Interview preference", hint: "How you want to select people, and any trade test." },
  { id: "documents", title: "Documents", hint: "What candidates need to bring, your files and a contact person." },
  { id: "review", title: "Review and submit", hint: "Check everything, then submit to Venkat Sai." },
] as const;

export type WizardStepId = (typeof WIZARD_STEPS)[number]["id"];
export type FormStepId = Exclude<WizardStepId, "review">;

export const STEP_INDEX = Object.fromEntries(WIZARD_STEPS.map((s, i) => [s.id, i])) as Record<WizardStepId, number>;

/** Requirement fields asked on each step (form field names as the server reads them). */
const STEP_SCHEMAS = {
  job: employerRequirementSchema.pick({ title: true, kind: true, industryId: true, description: true }),
  workers: employerRequirementSchema.pick({ joiningBy: true, urgency: true }),
  place: employerRequirementSchema.pick({ countryCode: true, locations: true }),
  pay: employerRequirementSchema.pick({ benefits: true }),
  living: employerRequirementSchema.pick({ accommodationProvided: true, foodProvided: true, transportProvided: true, workingHours: true, languageRequirements: true }),
  contract: employerRequirementSchema.pick({ contractDurationMonths: true }),
  interview: employerRequirementSchema.pick({ interviewMethod: true, interviewDetails: true, assessmentRequired: true, assessmentDetails: true }),
  documents: employerRequirementSchema.pick({ documentationRequirements: true, attachmentFileIds: true, contactName: true, contactDesignation: true, contactEmail: true, contactPhone: true }),
} satisfies Record<FormStepId, z.ZodType>;

const STEP_OF_FIELD: Record<string, FormStepId> = Object.fromEntries(
  (Object.entries(STEP_SCHEMAS) as [FormStepId, { shape: Record<string, unknown> }][]).flatMap(([step, schema]) => Object.keys(schema.shape).map((field) => [field, step])),
);

/** Trade-line fields asked on each step (a line is edited across steps 1, 2 and 4). */
const LINE_FIELDS: Partial<Record<FormStepId, readonly string[]>> = {
  job: ["id", "roleTitle", "jobCategoryId", "experienceMinYears", "experienceMaxYears", "qualification", "requiredSkills", "notes"],
  workers: ["positions"],
  pay: ["salaryMin", "salaryMax", "salaryCurrency", "salaryPeriod"],
};

const LINE_STEP: Record<string, FormStepId> = Object.fromEntries(
  (Object.entries(LINE_FIELDS) as [FormStepId, readonly string[]][]).flatMap(([step, fields]) => fields.map((field) => [field, step])),
);

/** The step that asks for a field, from a server or client error key ("title", "lines.2.salaryMax", "lines"). */
export function stepOfErrorKey(key: string): FormStepId | null {
  if (key === "lines") return "job";
  const line = /^lines\.\d+\.([A-Za-z]+)/.exec(key);
  if (line) return LINE_STEP[line[1]!] ?? "job";
  return STEP_OF_FIELD[key] ?? null;
}

/** The earliest step holding one of these errors. */
export function firstStepWithErrors(errors: FieldErrors): FormStepId | null {
  let best: FormStepId | null = null;
  for (const key of Object.keys(errors)) {
    const step = stepOfErrorKey(key);
    if (step && (best === null || STEP_INDEX[step] < STEP_INDEX[best])) best = step;
  }
  return best;
}

/** Errors that belong to one step. */
export function errorsOfStep(errors: FieldErrors, step: WizardStepId): FieldErrors {
  return Object.fromEntries(Object.entries(errors).filter(([key]) => stepOfErrorKey(key) === step));
}

function collect(out: FieldErrors, issues: z.ZodError["issues"], prefix = "", keep?: readonly string[]): void {
  for (const issue of issues) {
    const head = String(issue.path[0] ?? "");
    if (keep && !keep.includes(head)) continue;
    const key = `${prefix}${issue.path.map(String).join(".")}` || "_form";
    (out[key] ??= []).push(issue.message);
  }
}

/**
 * FormData to the plain object the server builds (blank text is undefined, `name[]` and repeated names are lists),
 * so the step schemas read exactly what will be posted.
 */
export function readFormValues(form: HTMLFormElement): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [rawKey, raw] of new FormData(form).entries()) {
    if (typeof raw !== "string" || rawKey.startsWith("$ACTION") || rawKey.endsWith(":json")) continue;
    const list = rawKey.endsWith("[]");
    const key = list ? rawKey.slice(0, -2) : rawKey;
    const value = raw.trim() === "" ? undefined : raw;
    const current = out[key];
    if (value === undefined) {
      if (!(key in out)) out[key] = list ? [] : undefined;
      continue;
    }
    if (Array.isArray(current)) out[key] = [...current, value];
    else if (current !== undefined || list) out[key] = current === undefined ? [value] : [current, value];
    else out[key] = value;
  }
  return out;
}

/** Field errors of one step (empty when the step can be left). Past joining dates are refused like on submit. */
export function validateStep(step: FormStepId, values: Record<string, unknown>, lines: readonly RequirementLineDraft[]): FieldErrors {
  const out: FieldErrors = {};
  const parsed = STEP_SCHEMAS[step].safeParse(values);
  if (!parsed.success) collect(out, parsed.error.issues);
  const keep = LINE_FIELDS[step];
  if (keep) {
    if (step === "job" && lines.length === 0) out.lines = ["Add at least one trade"];
    serializeLines(lines).forEach((line, i) => {
      const result = requirementLineSchema.safeParse(line);
      if (!result.success) collect(out, result.error.issues, `lines.${i}.`, keep);
    });
  }
  if (step === "workers" && !out.joiningBy && !isJoiningDateAcceptable(typeof values.joiningBy === "string" ? values.joiningBy : undefined)) {
    out.joiningBy = ["Choose today or a later date"];
  }
  return out;
}

/** Every form step, for the final submit. */
export function validateAll(values: Record<string, unknown>, lines: readonly RequirementLineDraft[]): FieldErrors {
  return Object.assign({}, ...WIZARD_STEPS.filter((s) => s.id !== "review").map((s) => validateStep(s.id as FormStepId, values, lines))) as FieldErrors;
}

const FIELD_LABELS: Record<string, string> = {
  title: "Requirement title",
  kind: "Type of requirement",
  industryId: "Industry",
  description: "Description",
  lines: "Trades",
  joiningBy: "Joining by",
  urgency: "Urgency",
  countryCode: "Country of work",
  locations: "Cities or work sites",
  benefits: "Benefits",
  workingHours: "Working hours",
  languageRequirements: "Languages",
  contractDurationMonths: "Contract length",
  interviewMethod: "Interview",
  interviewDetails: "Interview dates and venue",
  assessmentDetails: "Trade test details",
  documentationRequirements: "Documents candidates need",
  attachmentFileIds: "Your files",
  contactName: "Contact person",
  contactDesignation: "Designation",
  contactEmail: "Email",
  contactPhone: "Phone",
};

/** Labels for the error summary: "Trade 2" for a trade-line field, the field label otherwise. */
export function errorLabels(errors: FieldErrors): Record<string, string> {
  const out: Record<string, string> = {};
  for (const key of Object.keys(errors)) {
    const line = /^lines\.(\d+)\./.exec(key);
    const label = line ? `Trade ${Number(line[1]) + 1}` : FIELD_LABELS[key];
    if (label) out[key] = label;
  }
  return out;
}

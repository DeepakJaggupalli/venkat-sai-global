/**
 * Worker insurance and emergencies: zod schemas (client-safe). Staff forms only, so the messages are English.
 * Blank text and dates clear the stored value.
 */
import { z } from "zod";

import { EMERGENCY_CASE_KINDS, EMERGENCY_CASE_STATUSES, EMERGENCY_NOTE_MAX, PDOT_STATUSES, WORKER_INSURANCE_SCHEMES } from "@/db/schema/worker-welfare";
import { f, isCalendarDay } from "@/lib/validation";

/** YYYY-MM-DD kept as a string (date columns in string mode); blank → null. */
const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date")
  .refine(isCalendarDay, "Enter a valid date")
  .optional()
  .transform((v) => v ?? null);

/** Trimmed text; blank → null. */
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Use at most ${max} characters`)
    .optional()
    .transform((v) => v || null);

const policyFields = {
  insuranceScheme: f.enumOf(WORKER_INSURANCE_SCHEMES).optional().transform((v) => v ?? null),
  policyNumber: text(80),
  insurerName: text(120),
  insurerHelpline: text(200),
  policyStartsOn: day,
  policyEndsOn: day,
  notes: text(1000),
};

type PolicyValues = { insuranceScheme: string | null; policyNumber: string | null; policyStartsOn: string | null; policyEndsOn: string | null };

function checkPolicy(v: PolicyValues, ctx: z.RefinementCtx): void {
  if (v.policyNumber && !v.insuranceScheme) ctx.addIssue({ code: "custom", path: ["insuranceScheme"], message: "Choose the kind of policy." });
  if (v.policyStartsOn && v.policyEndsOn && v.policyEndsOn < v.policyStartsOn) ctx.addIssue({ code: "custom", path: ["policyEndsOn"], message: "The end date cannot be before the start date." });
}

/** The CV card: policy and PDOT (PDOT of placements stays on the mobilisation page). */
export const saveCvWelfareSchema = z
  .object({
    cvSubmissionId: f.uuid(),
    ...policyFields,
    pdotStatus: f.enumOf(PDOT_STATUSES).optional().transform((v) => v ?? null),
    pdotOn: day,
    pdotCentre: text(200),
  })
  .superRefine((v, ctx) => {
    checkPolicy(v, ctx);
    if (v.pdotStatus === "attended" && !v.pdotOn) ctx.addIssue({ code: "custom", path: ["pdotOn"], message: "Enter the date the worker attended." });
  });
export type SaveCvWelfareInput = z.output<typeof saveCvWelfareSchema>;

/** The mobilisation card: the policy only. */
export const saveMobilisationWelfareSchema = z.object({ mobilisationId: f.uuid(), ...policyFields }).superRefine(checkPolicy);
export type SaveMobilisationWelfareInput = z.output<typeof saveMobilisationWelfareSchema>;

/** Open a case: blank, or from a help request (the service copies the person, CV and country from it). */
export const openCaseSchema = z.object({
  helpRequestId: f.optionalUuid(),
  cvCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^VSG-CV-\d{4,}$/, "Use a CV code such as VSG-CV-000123")
    .optional(),
  kind: f.enumOf(EMERGENCY_CASE_KINDS),
  personName: text(120),
  countryCode: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/, "Choose a country")
    .optional()
    .transform((v) => v ?? null),
  place: text(200),
  employerName: text(160),
  reportedBy: text(120),
  note: text(EMERGENCY_NOTE_MAX),
});
export type OpenCaseInput = z.output<typeof openCaseSchema>;

/** Edit the facts of a case (kind included: a missing worker may later be found dead). */
export const editCaseSchema = z.object({
  id: f.uuid(),
  kind: f.enumOf(EMERGENCY_CASE_KINDS),
  personName: z.string().trim().min(1, "Enter the worker's name").max(120, "Use at most 120 characters"),
  countryCode: openCaseSchema.shape.countryCode,
  place: text(200),
  employerName: text(160),
  reportedBy: text(120),
  ownerUserId: f.optionalUuid(),
});
export type EditCaseInput = z.output<typeof editCaseSchema>;

export const caseNoteSchema = z.object({
  id: f.uuid(),
  kind: z.enum(["note", "contact"]),
  body: z.string().trim().min(1, "Write the note").max(EMERGENCY_NOTE_MAX, `Use at most ${EMERGENCY_NOTE_MAX} characters`),
});

export const toggleStepSchema = z.object({
  id: f.uuid(),
  step: z.string().regex(/^[a-z][a-z0-9_]{1,40}$/),
  done: z.boolean(),
});

export const caseIdSchema = z.object({ id: f.uuid() });

export const closeCaseSchema = z.object({
  id: f.uuid(),
  outcome: z.string().trim().min(1, "Write the outcome").max(500, "Use at most 500 characters"),
});

/** List filters from the URL: anything unknown is dropped, never an error. */
export const caseStatusParamSchema = z.enum(EMERGENCY_CASE_STATUSES);
export const WELFARE_VIEWS = ["ending", "missing", "pdot"] as const;
export type WelfareView = (typeof WELFARE_VIEWS)[number];
export const welfareViewParamSchema = z.enum(WELFARE_VIEWS);

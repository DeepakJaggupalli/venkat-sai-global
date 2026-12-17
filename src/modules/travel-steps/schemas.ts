/**
 * Medical and visa tracker: zod schemas (client-safe). Staff forms only, so the messages are English.
 *
 * The edit form posts every field: a blank date or text clears it, except the visa number, which is never sent back
 * to the browser: blank keeps the stored number and "Remove the visa number" clears it.
 */
import { z } from "zod";

import { f, isCalendarDay } from "@/lib/validation";

import {
  SUGGESTED_CV_STATUSES,
  TRAVEL_EMIGRATION_VALUES,
  TRAVEL_MEDICAL_VALUES,
  TRAVEL_STAMPING_VALUES,
  TRAVEL_STEP_VALUES,
  TRAVEL_TICKET_VALUES,
  TRAVEL_VISA_VALUES,
} from "./rules";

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

/** Spaces dropped and upper-cased, as mobilisation stores visa numbers. */
const visaNumber = z
  .string()
  .transform((v) => v.replace(/\s+/g, "").toUpperCase())
  .pipe(z.string().regex(/^[A-Z0-9/-]{4,40}$/, "Use 4 to 40 letters, numbers, / or -"))
  .optional();

export const saveTravelStepsSchema = z
  .object({
    cvSubmissionId: f.uuid(),
    medicalStatus: f.enumOf(TRAVEL_MEDICAL_VALUES),
    medicalCentre: text(200),
    medicalAppointmentOn: day,
    medicalResultOn: day,
    visaStatus: f.enumOf(TRAVEL_VISA_VALUES),
    visaAppliedOn: day,
    visaDecidedOn: day,
    visaNumber,
    removeVisaNumber: f.bool(),
    stampingStatus: f.enumOf(TRAVEL_STAMPING_VALUES),
    stampingSubmittedOn: day,
    stampedOn: day,
    emigrationStatus: f.enumOf(TRAVEL_EMIGRATION_VALUES),
    emigrationReference: text(120),
    emigrationClearedOn: day,
    ticketStatus: f.enumOf(TRAVEL_TICKET_VALUES),
    travelOn: day,
    flightDetails: text(1000),
    notes: text(2000),
  })
  .superRefine((v, ctx) => {
    if (v.visaDecidedOn && v.visaAppliedOn && v.visaDecidedOn < v.visaAppliedOn) {
      ctx.addIssue({ code: "custom", path: ["visaDecidedOn"], message: "The decision date cannot be before the date applied." });
    }
    if (v.stampedOn && v.stampingSubmittedOn && v.stampedOn < v.stampingSubmittedOn) {
      ctx.addIssue({ code: "custom", path: ["stampedOn"], message: "The stamped date cannot be before the date submitted." });
    }
    if (v.removeVisaNumber && v.visaNumber) {
      ctx.addIssue({ code: "custom", path: ["visaNumber"], message: "Leave this blank when removing the visa number." });
    }
  });
export type SaveTravelStepsInput = z.output<typeof saveTravelStepsSchema>;

/** The suggested CV stage move (re-checked by the service against the current steps). */
export const moveCvForStepSchema = z.object({ cvSubmissionId: f.uuid(), status: f.enumOf(SUGGESTED_CV_STATUSES) });

export const travelStepsCvSchema = z.object({ cvSubmissionId: f.uuid() });

/** Board filters from the URL: anything unknown is dropped, never an error. */
export const boardFiltersSchema = z.object({
  employer: z.uuid().optional().catch(undefined),
  requirement: z
    .string()
    .regex(/^(poster|job):[0-9a-f-]{36}$/i)
    .optional()
    .catch(undefined),
  step: z.enum(TRAVEL_STEP_VALUES).optional().catch(undefined),
  stuck: z.literal("1").optional().catch(undefined),
});
export type BoardFilters = z.output<typeof boardFiltersSchema>;

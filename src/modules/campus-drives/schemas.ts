import { z } from "zod";

import {
  CAMPUS_DRIVE_NOTES_MAX,
  CAMPUS_DRIVE_REASON_MAX,
  CAMPUS_DRIVE_SIGNUP_STATUSES,
  CAMPUS_DRIVE_STUDENTS_MAX,
  CAMPUS_DRIVE_TRADES_MAX,
  CAMPUS_SIGNUP_COURSE_MAX,
  CAMPUS_SIGNUP_NAME_MAX,
  CAMPUS_SIGNUP_RESULT_NOTE_MAX,
} from "@/db/schema/campus-drive-requests";
import { DEFAULT_LOCALE, LOCALES } from "@/i18n/config";
import { f } from "@/lib/validation";
import { optionalIsoDate, type FormOutput } from "@/modules/organizations/schemas";
import { campusDriveSchema } from "@/modules/training/schemas";

/**
 * Form schemas of the campus drive manager (client-safe). Error texts are English: the student sign-up page maps
 * field names to its own translations; the Command Centre and the Institution Portal show them as they are.
 */

/** An institution asks the office for a drive. */
export const driveRequestSchema = z
  .object({
    trades: f.text({ label: "Trades or courses", max: CAMPUS_DRIVE_TRADES_MAX }),
    studentsExpected: f.int({ min: 1, max: CAMPUS_DRIVE_STUDENTS_MAX }),
    preferredFrom: optionalIsoDate(),
    preferredTo: optionalIsoDate(),
    venue: f.optionalText(300),
    notes: f.longText(CAMPUS_DRIVE_NOTES_MAX),
  })
  .superRefine((v, ctx) => {
    if (v.preferredFrom && v.preferredTo && v.preferredTo < v.preferredFrom) ctx.addIssue({ code: "custom", path: ["preferredTo"], message: "The last date must be on or after the first date" });
  });
export type DriveRequestInput = FormOutput<typeof driveRequestSchema>;

export const requestIdSchema = z.object({ id: f.uuid() });

export const declineRequestSchema = z.object({
  id: f.uuid(),
  reason: f.text({ label: "Reason", max: CAMPUS_DRIVE_REASON_MAX }),
});

/** Schedule a request: the campus drive form of the training module plus the request. */
export const scheduleRequestSchema = campusDriveSchema.and(z.object({ requestId: f.uuid() }));

export const driveIdSchema = z.object({ driveId: f.uuid() });
export const signupsOpenSchema = z.object({ driveId: f.uuid(), open: z.boolean() });

/** The student's sign-up form (/drive/<token>, no account). */
export const driveSignupSchema = z
  .object({
    token: z.string().trim().min(10).max(512),
    fullName: f.text({ label: "Your name", max: CAMPUS_SIGNUP_NAME_MAX }),
    phone: f.phone(),
    jobCategoryId: f.optionalUuid(),
    tradeOther: f.optionalText(120),
    course: f.optionalText(CAMPUS_SIGNUP_COURSE_MAX),
    adultConfirmed: f.bool(),
    consentToContact: f.bool(),
    shareResultWithInstitution: f.bool(),
    locale: z.enum(LOCALES).catch(DEFAULT_LOCALE),
    /** Honeypot (hidden field): accepted, the service drops the sign-up silently. */
    website: z.string().max(500).optional(),
  })
  .superRefine((v, ctx) => {
    if (!v.jobCategoryId && !v.tradeOther) ctx.addIssue({ code: "custom", path: ["jobCategoryId"], message: "Choose or type your trade" });
    // Under 18: no consent error; the service shows the polite stop message and stores nothing.
    if (v.adultConfirmed && !v.consentToContact) ctx.addIssue({ code: "custom", path: ["consentToContact"], message: "Please agree that we may contact you about this drive" });
  });
export type DriveSignupInput = z.output<typeof driveSignupSchema>;

export const signupIdSchema = z.object({ id: f.uuid() });

export const signupStatusSchema = z.object({
  id: f.uuid(),
  status: f.enumOf(CAMPUS_DRIVE_SIGNUP_STATUSES, "Choose a result"),
  resultNote: f.optionalText(CAMPUS_SIGNUP_RESULT_NOTE_MAX),
});
export type SignupStatusInput = z.output<typeof signupStatusSchema>;

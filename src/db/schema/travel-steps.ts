/**
 * Medical and visa tracker (ops.medical_visa_tracker). Layer 48 — after core (users), recruitment (12, the emigration
 * clearance statuses of mobilisation) and cv_submissions (17); imports nothing from a later layer.
 *
 * The steps between selection and travel for a website CV (the CV track: Selected, Medical, Visa, Ticket): medical at a
 * GCC-approved medical centre, visa, visa stamping, India emigration clearance (eMigrate) and the ticket. People Portal
 * placements already have these steps on mobilisation_records (recruitment.mobilisation), which cannot hold a CV
 * (placement_id is required), so this table is the CV-track twin of those columns with the same vocabulary; the staff
 * board lists both. One row per CV, made on the first save. Privacy: the visa number is encrypted (+ last 4, revealed
 * with candidates.view_documents, logged); medical holds the result only, never diagnoses; `notes` is internal. The
 * worker sees the current step and its dates only. A deleted CV deletes its row.
 */
import { sql } from "drizzle-orm";
import { check, date, index, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { pk, timestamps, tstz } from "./_shared";
import { users } from "./core";
import { cvSubmissions } from "./cv-submissions";
import { EMIGRATION_CLEARANCE_STATUSES } from "./recruitment";

/** Same names as MOBILISATION_MEDICAL_STATUSES where they mean the same; "repeat" = the centre asked for a repeat test. */
export const TRAVEL_MEDICAL_STATUSES = ["pending", "scheduled", "fit", "unfit", "repeat", "not_required"] as const;
export type TravelMedicalStatus = (typeof TRAVEL_MEDICAL_STATUSES)[number];

/** A subset of MOBILISATION_VISA_STATUSES. */
export const TRAVEL_VISA_STATUSES = ["not_started", "applied", "approved", "rejected", "not_required"] as const;
export type TravelVisaStatus = (typeof TRAVEL_VISA_STATUSES)[number];

/** Visa stamping in the passport (embassy or consulate), where the destination needs it. */
export const TRAVEL_STAMPING_STATUSES = ["not_started", "submitted", "stamped", "not_required"] as const;
export type TravelStampingStatus = (typeof TRAVEL_STAMPING_STATUSES)[number];

export const TRAVEL_TICKET_STATUSES = ["not_booked", "booked", "not_required"] as const;
export type TravelTicketStatus = (typeof TRAVEL_TICKET_STATUSES)[number];

/** The first step not yet done, in this order ("ready" = every step done or not required). Set by the service on save. */
export const TRAVEL_TRACK_STEPS = ["medical", "visa", "stamping", "emigration", "ticket", "ready"] as const;
export type TravelTrackStep = (typeof TRAVEL_TRACK_STEPS)[number];

export const cvTravelSteps = pgTable(
  "cv_travel_steps",
  {
    id: pk(),
    cvSubmissionId: uuid()
      .notNull()
      .references(() => cvSubmissions.id, { onDelete: "cascade" }),
    currentStep: text({ enum: TRAVEL_TRACK_STEPS }).notNull().default("medical"),
    /** When currentStep last changed: drives the "not moved for medical_visa.stuck_days" warning. */
    stepChangedAt: tstz().notNull().defaultNow(),
    medicalStatus: text({ enum: TRAVEL_MEDICAL_STATUSES }).notNull().default("pending"),
    /** Name of the GCC-approved medical centre, as staff typed it. */
    medicalCentre: text(),
    medicalAppointmentOn: date({ mode: "string" }),
    medicalResultOn: date({ mode: "string" }),
    visaStatus: text({ enum: TRAVEL_VISA_STATUSES }).notNull().default("not_started"),
    visaAppliedOn: date({ mode: "string" }),
    /** Approved or rejected on. */
    visaDecidedOn: date({ mode: "string" }),
    /** encryptField(visaNumber). */
    visaNumberEncrypted: text(),
    visaNumberLast4: text(),
    stampingStatus: text({ enum: TRAVEL_STAMPING_STATUSES }).notNull().default("not_started"),
    stampingSubmittedOn: date({ mode: "string" }),
    stampedOn: date({ mode: "string" }),
    emigrationStatus: text({ enum: EMIGRATION_CLEARANCE_STATUSES }).notNull().default("not_assessed"),
    /** eMigrate application / clearance reference (staff only). */
    emigrationReference: text(),
    emigrationClearedOn: date({ mode: "string" }),
    ticketStatus: text({ enum: TRAVEL_TICKET_STATUSES }).notNull().default("not_booked"),
    travelOn: date({ mode: "string" }),
    /** Flight number and times (staff only). */
    flightDetails: text(),
    /** Internal, never shown to the worker. */
    notes: text(),
    updatedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("cv_travel_steps_cv_uq").on(t.cvSubmissionId),
    index("cv_travel_steps_step_idx").on(t.currentStep, t.stepChangedAt),
    index("cv_travel_steps_updated_by_idx").on(t.updatedByUserId),
    index("cv_travel_steps_travel_idx").on(t.travelOn).where(sql`${t.travelOn} is not null`),
    check("cv_travel_steps_visa_last4_chk", sql`${t.visaNumberLast4} is null or char_length(${t.visaNumberLast4}) <= 4`),
    check("cv_travel_steps_visa_number_chk", sql`(${t.visaNumberEncrypted} is null) = (${t.visaNumberLast4} is null)`),
    check("cv_travel_steps_visa_dates_chk", sql`${t.visaDecidedOn} is null or ${t.visaAppliedOn} is null or ${t.visaDecidedOn} >= ${t.visaAppliedOn}`),
    check("cv_travel_steps_stamping_dates_chk", sql`${t.stampedOn} is null or ${t.stampingSubmittedOn} is null or ${t.stampedOn} >= ${t.stampingSubmittedOn}`),
    check("cv_travel_steps_text_chk", sql`(${t.notes} is null or char_length(${t.notes}) <= 2000) and (${t.medicalCentre} is null or char_length(${t.medicalCentre}) <= 200)`),
  ],
);

/**
 * Worker insurance and emergencies (ops.worker_welfare, ops.emergencies). Layer 68 — after core (users), taxonomy
 * (countries), recruitment (placements, mobilisation_records, layer 12), cv_submissions (17) and help_requests (30);
 * imports nothing from a later layer.
 *
 *  - worker_welfare: one row per CV (the CV track of the medical and visa tracker) or per mobilisation (People Portal
 *    placements): the insurance policy of a worker going abroad (PBBY, Pravasi Bharatiya Bima Yojana, for ECR passport
 *    holders, or another policy) as written on the policy: number, insurer, the insurer's helpline as printed, dates;
 *    and, for the CV track only, PDOT (Pre-Departure Orientation Training) attendance. Placements keep PDOT on
 *    mobilisation_records (pdos_*), never twice. The policy copy itself goes to the existing documents (CV documents or
 *    the mobilisation checklist, category insurance), never a second upload here. Nothing about who must buy which
 *    policy is stated by the system: the official eMigrate page is linked instead.
 *  - emergency_cases + emergency_case_updates: staff case files for a worker abroad in hospital, in a legal problem,
 *    missing, or who died (with the repatriation steps), opened by staff or from a help request. The checklist keys and
 *    their official links (Indian embassy or consulate from the reviewed country pages, MADAD, eMigrate, the insurer's
 *    helpline from the policy) live in src/modules/worker-welfare; this table stores only what was done, when and by
 *    whom. Health, legal and death details are sensitive: staff with candidates.manage only, reads logged, never shown
 *    to employers, partners or the public. `personName` is a snapshot so a case survives a CV erasure (the CV link is
 *    set null); erasure requests also clear the case's free text (privacy module).
 * `insuranceExpiryAlertedFor` holds the expiry date the "insurance ends soon" digest was sent for (same pattern as
 * employer_papers), so a renewed policy is watched again without a reset.
 */
import { sql } from "drizzle-orm";
import { check, date, index, jsonb, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { countryCode, createdAtOnly, emptyJsonObject, pk, timestamps, tstz } from "./_shared";
import { users } from "./core";
import { cvSubmissions } from "./cv-submissions";
import { helpRequests } from "./help-requests";
import { mobilisationRecords, placements } from "./recruitment";
import { countries } from "./taxonomy";

/** pbby = Pravasi Bharatiya Bima Yojana · other = another policy (employer's or private). */
export const WORKER_INSURANCE_SCHEMES = ["pbby", "other"] as const;
export type WorkerInsuranceScheme = (typeof WORKER_INSURANCE_SCHEMES)[number];

/** CV track only: not_needed (staff decided) · pending · booked (date set) · attended. */
export const PDOT_STATUSES = ["pending", "booked", "attended", "not_needed"] as const;
export type PdotStatus = (typeof PDOT_STATUSES)[number];

export const EMERGENCY_CASE_KINDS = ["hospital", "legal", "death", "missing", "other"] as const;
export type EmergencyCaseKind = (typeof EMERGENCY_CASE_KINDS)[number];

/** open = new · in_progress = someone is working on it · closed = finished (with an outcome). */
export const EMERGENCY_CASE_STATUSES = ["open", "in_progress", "closed"] as const;
export type EmergencyCaseStatus = (typeof EMERGENCY_CASE_STATUSES)[number];

/** note = staff note · step = a checklist step done or undone · status = status change · contact = someone was contacted. */
export const EMERGENCY_UPDATE_KINDS = ["note", "step", "status", "contact"] as const;
export type EmergencyUpdateKind = (typeof EMERGENCY_UPDATE_KINDS)[number];

/** Checklist step key -> when it was done and by whom (keys defined per kind in src/modules/worker-welfare). */
export type EmergencyChecklistState = Record<string, { doneAt: string; byUserId: string | null }>;

export const WELFARE_TEXT_MAX = 200;
export const EMERGENCY_NOTE_MAX = 2000;

export const workerWelfare = pgTable(
  "worker_welfare",
  {
    id: pk(),
    /** CV track (one row per CV). Exactly one of cvSubmissionId / mobilisationId. */
    cvSubmissionId: uuid().references(() => cvSubmissions.id, { onDelete: "cascade" }),
    /** People Portal placement track (one row per mobilisation). */
    mobilisationId: uuid().references(() => mobilisationRecords.id, { onDelete: "cascade" }),
    insuranceScheme: text({ enum: WORKER_INSURANCE_SCHEMES }),
    /** As printed on the policy (staff only; the worker sees it on their own travel page). */
    policyNumber: text(),
    insurerName: text(),
    /** The insurer's helpline or claims contact as printed on the policy (phone, email or https link). */
    insurerHelpline: text(),
    policyStartsOn: date({ mode: "string" }),
    policyEndsOn: date({ mode: "string" }),
    /** CV track only (placements: mobilisation_records.pdos_*). */
    pdotStatus: text({ enum: PDOT_STATUSES }),
    pdotOn: date({ mode: "string" }),
    /** Where the PDOT was held, as typed by staff. */
    pdotCentre: text(),
    /** policyEndsOn the "insurance ends soon" digest was last sent for. */
    insuranceExpiryAlertedFor: date({ mode: "string" }),
    /** Internal, never shown to the worker. */
    notes: text(),
    updatedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("worker_welfare_cv_uq").on(t.cvSubmissionId),
    uniqueIndex("worker_welfare_mobilisation_uq").on(t.mobilisationId),
    index("worker_welfare_updated_by_idx").on(t.updatedByUserId),
    // Daily "insurance ends soon" digest.
    index("worker_welfare_policy_ends_idx").on(t.policyEndsOn).where(sql`${t.policyEndsOn} is not null`),
    check("worker_welfare_subject_chk", sql`(${t.cvSubmissionId} is null) <> (${t.mobilisationId} is null)`),
    check("worker_welfare_pdot_track_chk", sql`${t.mobilisationId} is null or (${t.pdotStatus} is null and ${t.pdotOn} is null and ${t.pdotCentre} is null)`),
    check("worker_welfare_policy_dates_chk", sql`${t.policyEndsOn} is null or ${t.policyStartsOn} is null or ${t.policyEndsOn} >= ${t.policyStartsOn}`),
    check("worker_welfare_policy_scheme_chk", sql`${t.policyNumber} is null or ${t.insuranceScheme} is not null`),
    check(
      "worker_welfare_text_chk",
      sql`(${t.policyNumber} is null or char_length(${t.policyNumber}) <= 80) and (${t.insurerName} is null or char_length(${t.insurerName}) <= 120) and (${t.insurerHelpline} is null or char_length(${t.insurerHelpline}) <= 200) and (${t.pdotCentre} is null or char_length(${t.pdotCentre}) <= 200) and (${t.notes} is null or char_length(${t.notes}) <= 1000)`,
    ),
  ],
);

export const emergencyCases = pgTable(
  "emergency_cases",
  {
    id: pk(),
    /** VSG-EMG-000123 — nextCode("EMG"). */
    code: text().notNull(),
    kind: text({ enum: EMERGENCY_CASE_KINDS }).notNull(),
    status: text({ enum: EMERGENCY_CASE_STATUSES }).notNull().default("open"),
    /** The worker's name at opening (kept when the CV is erased: then cleared by the privacy module). */
    personName: text().notNull(),
    cvSubmissionId: uuid().references(() => cvSubmissions.id, { onDelete: "set null" }),
    placementId: uuid().references(() => placements.id, { onDelete: "set null" }),
    /** The help request this case was opened from. */
    helpRequestId: uuid().references(() => helpRequests.id, { onDelete: "set null" }),
    countryCode: countryCode().references(() => countries.code),
    /** City, hospital, police station or court as typed by staff. */
    place: text(),
    /** Employer abroad as known to staff. */
    employerName: text(),
    /** Who reported it (family, employer, worker, embassy...), free text. */
    reportedBy: text(),
    /** Steps done (keys per kind in src/modules/worker-welfare). */
    checklist: jsonb().$type<EmergencyChecklistState>().notNull().default(emptyJsonObject),
    /** Staff member in charge. */
    ownerUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    /** Last update (any timeline row): drives the "no update for emergencies.stale_hours" reminder. */
    lastUpdateAt: tstz().notNull().defaultNow(),
    /** Last time the stale reminder was sent (one per stale period). */
    staleAlertedAt: tstz(),
    closedAt: tstz(),
    /** Short outcome when closed (staff only). */
    outcome: text(),
    createdByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("emergency_cases_code_uq").on(t.code),
    index("emergency_cases_status_idx").on(t.status, t.lastUpdateAt),
    index("emergency_cases_cv_idx").on(t.cvSubmissionId),
    index("emergency_cases_placement_idx").on(t.placementId),
    index("emergency_cases_help_request_idx").on(t.helpRequestId),
    index("emergency_cases_country_idx").on(t.countryCode),
    index("emergency_cases_owner_idx").on(t.ownerUserId, t.status),
    index("emergency_cases_created_by_idx").on(t.createdByUserId),
    check("emergency_cases_name_chk", sql`btrim(${t.personName}) <> '' and char_length(${t.personName}) <= 120`),
    check(
      "emergency_cases_text_chk",
      sql`(${t.place} is null or char_length(${t.place}) <= 200) and (${t.employerName} is null or char_length(${t.employerName}) <= 160) and (${t.reportedBy} is null or char_length(${t.reportedBy}) <= 120) and (${t.outcome} is null or char_length(${t.outcome}) <= 500)`,
    ),
    check("emergency_cases_checklist_chk", sql`jsonb_typeof(${t.checklist}) = 'object'`),
    check("emergency_cases_closed_chk", sql`(${t.status} = 'closed') = (${t.closedAt} is not null)`),
  ],
);

/** Timeline of a case: notes, steps, status changes and contacts made. Append-only (the service never edits rows). */
export const emergencyCaseUpdates = pgTable(
  "emergency_case_updates",
  {
    id: pk(),
    caseId: uuid()
      .notNull()
      .references(() => emergencyCases.id, { onDelete: "cascade" }),
    kind: text({ enum: EMERGENCY_UPDATE_KINDS }).notNull(),
    /** Checklist step key (kind step). */
    stepKey: text(),
    body: text(),
    createdByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    ...createdAtOnly,
  },
  (t) => [
    index("emergency_case_updates_case_idx").on(t.caseId, t.createdAt),
    index("emergency_case_updates_created_by_idx").on(t.createdByUserId),
    check("emergency_case_updates_body_chk", sql`${t.body} is null or char_length(${t.body}) <= 2000`),
    check("emergency_case_updates_step_chk", sql`(${t.kind} = 'step') = (${t.stepKey} is not null) and (${t.stepKey} is null or ${t.stepKey} ~ '^[a-z][a-z0-9_]{1,40}$')`),
    check("emergency_case_updates_content_chk", sql`${t.kind} = 'step' or ${t.body} is not null`),
  ],
);

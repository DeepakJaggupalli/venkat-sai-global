/**
 * Welding and trade test records (assessments.test_records). Layer 70 — after core (users, files) and training
 * (skill_assessments); imports nothing from a later layer.
 *
 *  - skill_test_records: one row per Venkat Sai skill assessment (skill_assessments, usually a trade test) with the
 *    test piece details staff write down in the workshop: coupon number, base material, thickness, pipe diameter (null
 *    for a plate), filler / electrode, who inspected it and when, and photos of the coupon. Process, position and the
 *    procedure reference stay on skill_assessments (never twice). Free text describes how the test was set up; nothing
 *    here states or implies an outside certification, and the printed record always says so (src/modules/skill-test-records).
 *  - skill_test_inspections: the result of each check on the coupon (visual, bend tests, radiography, ...) as the
 *    inspector recorded it, with the report number when there is one. "not_done" keeps a planned check visible.
 * Photos are private files (purpose candidate_document, like the assessment evidence); `printPhotoFileId` is the one
 * photo the owner chose to print on the test record page of the certificate (null = no photo printed). Staff only
 * (recruitment.assessments); the public certificate check shows the printed facts only, never photos or notes.
 */
import { sql } from "drizzle-orm";
import { boolean, check, date, index, integer, numeric, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { pk, timestamps } from "./_shared";
import { files, users } from "./core";
import { skillAssessments } from "./training";

/** Checks done on a test coupon (labels in src/modules/skill-test-records). */
export const SKILL_TEST_METHODS = ["visual", "face_bend", "root_bend", "side_bend", "radiography", "ultrasonic", "macro_etch", "fracture", "other"] as const;
export type SkillTestMethod = (typeof SKILL_TEST_METHODS)[number];

/** As the inspector recorded it: accepted · rejected · not_done (planned, not carried out). */
export const SKILL_TEST_RESULTS = ["accepted", "rejected", "not_done"] as const;
export type SkillTestResult = (typeof SKILL_TEST_RESULTS)[number];

export const SKILL_TEST_TEXT_MAX = 120;
export const SKILL_TEST_NOTE_MAX = 1000;
export const SKILL_TEST_MAX_INSPECTIONS = 12;

export const skillTestRecords = pgTable(
  "skill_test_records",
  {
    id: pk(),
    skillAssessmentId: uuid()
      .notNull()
      .references(() => skillAssessments.id, { onDelete: "cascade" }),
    /** Number stamped or written on the test piece. */
    couponNumber: text(),
    /** e.g. "Carbon steel A106 Gr. B" (free text, as written by the inspector). */
    baseMaterial: text(),
    thicknessMm: numeric({ precision: 6, scale: 2, mode: "number" }),
    /** Outside diameter of a pipe coupon; null for a plate. */
    pipeDiameterMm: numeric({ precision: 7, scale: 2, mode: "number" }),
    /** Filler wire / electrode, e.g. "ER70S-2 root, E7018 fill". */
    fillerMaterial: text(),
    /** Who inspected the coupon (snapshot name; the inspector may have no account). */
    inspectorName: text(),
    inspectorUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    inspectedOn: date({ mode: "string" }),
    /** Private photos of the coupon (purpose candidate_document). */
    photoFileIds: uuid().array().notNull().$defaultFn(() => []),
    /** The one photo printed on the certificate's test record page; null = none. */
    printPhotoFileId: uuid().references(() => files.id, { onDelete: "set null" }),
    /** Print this record with the trade test certificate (when the print switch is on). */
    printOnCertificate: boolean().notNull().default(true),
    /** Staff-only notes, never printed or shown publicly. */
    internalNotes: text(),
    updatedByUserId: uuid().references(() => users.id, { onDelete: "set null" }),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("skill_test_records_assessment_uq").on(t.skillAssessmentId),
    index("skill_test_records_inspector_idx").on(t.inspectorUserId),
    index("skill_test_records_print_photo_idx").on(t.printPhotoFileId),
    index("skill_test_records_updated_by_idx").on(t.updatedByUserId),
    index("skill_test_records_coupon_idx").on(t.couponNumber).where(sql`${t.couponNumber} is not null`),
    check("skill_test_records_thickness_chk", sql`${t.thicknessMm} is null or (${t.thicknessMm} > 0 and ${t.thicknessMm} <= 500)`),
    check("skill_test_records_diameter_chk", sql`${t.pipeDiameterMm} is null or (${t.pipeDiameterMm} > 0 and ${t.pipeDiameterMm} <= 5000)`),
    check(
      "skill_test_records_text_chk",
      sql`coalesce(char_length(${t.couponNumber}), 0) <= 120 and coalesce(char_length(${t.baseMaterial}), 0) <= 120 and coalesce(char_length(${t.fillerMaterial}), 0) <= 120 and coalesce(char_length(${t.inspectorName}), 0) <= 120`,
    ),
    check("skill_test_records_notes_chk", sql`${t.internalNotes} is null or char_length(${t.internalNotes}) <= 1000`),
    check("skill_test_records_photos_chk", sql`cardinality(${t.photoFileIds}) <= 20`),
  ],
);

export const skillTestInspections = pgTable(
  "skill_test_inspections",
  {
    id: pk(),
    recordId: uuid()
      .notNull()
      .references(() => skillTestRecords.id, { onDelete: "cascade" }),
    method: text({ enum: SKILL_TEST_METHODS }).notNull(),
    /** Name of the check when method is "other". */
    methodOther: text(),
    result: text({ enum: SKILL_TEST_RESULTS }).notNull(),
    /** Report or film number, as written on the inspection report. */
    reportNumber: text(),
    /** Inspector of this check when different from the record's inspector. */
    inspectorName: text(),
    inspectedOn: date({ mode: "string" }),
    /** Printed remarks, e.g. "No open discontinuity over 3 mm". */
    remarks: text(),
    position: integer().notNull().default(0),
    ...timestamps,
  },
  (t) => [
    index("skill_test_inspections_record_idx").on(t.recordId, t.position),
    check("skill_test_inspections_other_chk", sql`${t.method} <> 'other' or (${t.methodOther} is not null and btrim(${t.methodOther}) <> '')`),
    check(
      "skill_test_inspections_text_chk",
      sql`coalesce(char_length(${t.methodOther}), 0) <= 120 and coalesce(char_length(${t.reportNumber}), 0) <= 120 and coalesce(char_length(${t.inspectorName}), 0) <= 120 and coalesce(char_length(${t.remarks}), 0) <= 300`,
    ),
    check("skill_test_inspections_position_chk", sql`${t.position} >= 0`),
  ],
);

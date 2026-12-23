/**
 * Test record form (client-safe zod). The checks post as `inspections:json` (blank strings inside the JSON are
 * treated as empty); photos post as `photoFileIds[]` from FileUpload. Lengths and mm limits mirror the CHECK
 * constraints; the photo count from the setting test_records.max_photos is checked by the service.
 */
import { z } from "zod";

import { f, isCalendarDay } from "@/lib/validation";

import { SKILL_TEST_MAX_INSPECTIONS, SKILL_TEST_METHODS, SKILL_TEST_NOTE_MAX, SKILL_TEST_RESULTS, SKILL_TEST_TEXT_MAX, TEST_RECORD_LIMITS } from "./labels";

const blank = (v: unknown) => (v === "" || v === null ? undefined : v);

const text = (max: number = SKILL_TEST_TEXT_MAX) => z.preprocess(blank, f.optionalText(max));

const day = z.preprocess(
  blank,
  z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Enter a valid date")
    .refine(isCalendarDay, "Enter a valid date")
    .optional(),
);

/** Millimetres above 0 up to `max`, kept to 2 decimals like the column. */
const mm = (max: number) =>
  z.preprocess(
    blank,
    z.coerce
      .number({ error: "Enter a number in mm" })
      .gt(0, "Enter more than 0 mm")
      .max(max, `Enter ${max} mm or less`)
      .transform((v) => Math.round(v * 100) / 100)
      .optional(),
  );

export const testInspectionInputSchema = z
  .object({
    method: f.enumOf(SKILL_TEST_METHODS, "Choose the check"),
    methodOther: text(),
    result: f.enumOf(SKILL_TEST_RESULTS, "Choose the result"),
    reportNumber: text(),
    inspectorName: text(),
    inspectedOn: day,
    remarks: text(TEST_RECORD_LIMITS.remarks),
  })
  .superRefine((v, ctx) => {
    if (v.method === "other" && !v.methodOther) ctx.addIssue({ code: "custom", path: ["methodOther"], message: "Name the check" });
  });
export type TestInspectionInput = z.output<typeof testInspectionInputSchema>;

export const testRecordFormSchema = z
  .object({
    assessmentId: f.uuid(),
    couponNumber: text(),
    baseMaterial: text(),
    thicknessMm: mm(TEST_RECORD_LIMITS.thicknessMm),
    pipeDiameterMm: mm(TEST_RECORD_LIMITS.pipeDiameterMm),
    fillerMaterial: text(),
    inspectorName: text(),
    inspectedOn: day,
    photoFileIds: f.uuidArray().pipe(z.array(z.uuid()).max(TEST_RECORD_LIMITS.photosHard, `Keep at most ${TEST_RECORD_LIMITS.photosHard} photos`)),
    printPhotoFileId: z.preprocess(blank, f.optionalUuid()),
    printOnCertificate: f.bool(),
    internalNotes: text(SKILL_TEST_NOTE_MAX),
    inspections: z.preprocess((v) => v ?? [], z.array(testInspectionInputSchema, { error: "The checks could not be read. Reload the page and try again." }).max(SKILL_TEST_MAX_INSPECTIONS, `Record at most ${SKILL_TEST_MAX_INSPECTIONS} checks`)),
  })
  .superRefine((v, ctx) => {
    if (v.printPhotoFileId && !v.photoFileIds.includes(v.printPhotoFileId)) ctx.addIssue({ code: "custom", path: ["printPhotoFileId"], message: "Choose one of the photos above, or no photo" });
  });
export type TestRecordFormInput = z.output<typeof testRecordFormSchema>;

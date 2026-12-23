/**
 * Client-safe words for trade test records: check (method) and result labels, options for the selects, limits that
 * mirror the CHECK constraints of skill_test_records / skill_test_inspections, the switches and the fixed wording that
 * says a record is a Venkat Sai test result. "accepted" is printed as "Accepted", never "Certified" or "Qualified".
 */
import type { Tone } from "@/components/shared/tones";
import { SKILL_TEST_METHODS, SKILL_TEST_RESULTS, type SkillTestMethod, type SkillTestResult } from "@/db/schema/skill-test-records";

export { SKILL_TEST_MAX_INSPECTIONS, SKILL_TEST_METHODS, SKILL_TEST_NOTE_MAX, SKILL_TEST_RESULTS, SKILL_TEST_TEXT_MAX, type SkillTestMethod, type SkillTestResult } from "@/db/schema/skill-test-records";

/** Limits from the schema CHECK constraints (mm values are numeric(6,2) / numeric(7,2)). */
export const TEST_RECORD_LIMITS = { thicknessMm: 500, pipeDiameterMm: 5000, remarks: 300, photosHard: 20 } as const;

export const TEST_RECORD_FEATURE = "assessments.test_records" as const;
export const TEST_RECORD_PERMISSION = "recruitment.assessments" as const;

export const METHOD_LABELS: Record<SkillTestMethod, string> = {
  visual: "Visual inspection",
  face_bend: "Face bend test",
  root_bend: "Root bend test",
  side_bend: "Side bend test",
  radiography: "Radiography (RT)",
  ultrasonic: "Ultrasonic test (UT)",
  macro_etch: "Macro etch",
  fracture: "Fracture test",
  other: "Other check",
};

export const RESULT_LABELS: Record<SkillTestResult, string> = { accepted: "Accepted", rejected: "Rejected", not_done: "Not done" };

export const RESULT_TONE: Record<SkillTestResult, Tone> = { accepted: "success", rejected: "danger", not_done: "neutral" };

export const METHOD_OPTIONS = SKILL_TEST_METHODS.map((value) => ({ value, label: METHOD_LABELS[value] }));
export const RESULT_OPTIONS = SKILL_TEST_RESULTS.map((value) => ({ value, label: RESULT_LABELS[value] }));

/** The check's name: the typed name for "other", else the label. */
export function methodName(method: SkillTestMethod, methodOther: string | null | undefined): string {
  return method === "other" && methodOther?.trim() ? methodOther.trim() : METHOD_LABELS[method];
}

/** "12.5 mm" (no trailing zeros); null for no value. */
export function formatMm(value: number | null | undefined): string | null {
  if (value == null || !Number.isFinite(value)) return null;
  return `${Number(value.toFixed(2))} mm`;
}

/** Printed on the test record page from code, so no setting or typed text can remove it. */
export const TEST_RECORD_DISCLAIMER = "This page records a Venkat Sai practical test. It is not an externally accredited certification.";

/** The label every printed or shown record carries. */
export function testRecordLabel(procedureReference: string | null | undefined): string {
  const ref = procedureReference?.trim();
  return `Venkat Sai test result (Venkat Sai assessment${ref ? `, procedure reference ${ref}` : ""}); not an outside certification`;
}

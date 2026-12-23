/**
 * Free CV maker (client-safe): the form contract is the paid resume service's `resumeDetailsSchema` (same layout,
 * same rules), plus the optional "send to the office" fields of the Send your CV form. Nothing here is stored: the
 * details live only in the request that makes the PDF.
 *
 * Form inputs are named by their path in the details ("passport.number", "abroadExperience.0.from"), so the field
 * errors returned by the route handlers point straight at the inputs. `cvFormToDetailsInput` turns the posted form back
 * into the nested object (works for the enhanced form and for plain posts without JavaScript).
 */
import { z } from "zod";

import { cvSubmissionFieldsSchema, OTHER_TRADE } from "@/modules/operations/cv-submission-schemas";
import { MAX_EXPERIENCE_ROWS, resumeDetailsSchema, type ResumeDetails } from "@/modules/resume-service/schemas";

export { MARITAL_STATUS_OPTIONS, MAX_EXPERIENCE_ROWS, RESUME_PHOTO_ACCEPT as CV_PHOTO_ACCEPT, RESUME_PHOTO_MAX_BYTES as CV_PHOTO_MAX_BYTES } from "@/modules/resume-service/schemas";

export const cvMakerDetailsSchema = resumeDetailsSchema;
export type CvMakerDetails = ResumeDetails;

export const CV_EXPERIENCE_GROUPS = ["abroadExperience", "indiaExperience"] as const;
export type CvExperienceGroup = (typeof CV_EXPERIENCE_GROUPS)[number];
export const CV_EXPERIENCE_FIELDS = ["organisation", "location", "from", "to", "designation"] as const;

/** Text inputs of the "about you" and contact sections, in form order (also the error-summary order). */
export const CV_TEXT_FIELDS = [
  "postAppliedFor",
  "name",
  "fatherName",
  "dateOfBirth",
  "maritalStatus",
  "nationality",
  "religion",
  "languages",
  "educationQualification",
  "technicalQualification",
  "contactPhone",
  "alternatePhone",
  "email",
  "permanentAddress",
] as const;
export type CvTextField = (typeof CV_TEXT_FIELDS)[number];

export const CV_PASSPORT_FIELDS = ["number", "dateOfIssue", "dateOfExpiry", "placeOfIssue"] as const;

/** "Send this CV to the office": trade (job category or Other), preferred country, consent tick and the honeypot. */
export const cvMakerSendSchema = cvSubmissionFieldsSchema
  .pick({ trade: true, tradeOther: true, preferredCountryCode: true, consentToContact: true, website: true })
  .superRefine((v, ctx) => {
    if (v.trade === OTHER_TRADE && !v.tradeOther) ctx.addIssue({ code: "custom", path: ["tradeOther"], message: "Type your trade" });
    if (v.trade !== OTHER_TRADE && !z.uuid().safeParse(v.trade).success) ctx.addIssue({ code: "custom", path: ["trade"], message: "Choose your trade" });
  });
export type CvMakerSendInput = z.output<typeof cvMakerSendSchema>;

/** The prefilled values of the client form (strings only; ISO dates for date inputs). */
export type CvExperienceRowValues = { organisation: string; location: string; from: string; to: string; current: boolean; designation: string };
export type CvFormValues = Record<CvTextField, string> & {
  passport: Record<(typeof CV_PASSPORT_FIELDS)[number], string>;
  abroadExperience: CvExperienceRowValues[];
  indiaExperience: CvExperienceRowValues[];
  declarationPlace: string;
};

export const EMPTY_EXPERIENCE_ROW: CvExperienceRowValues = { organisation: "", location: "", from: "", to: "", current: false, designation: "" };

export function emptyCvFormValues(): CvFormValues {
  return {
    ...(Object.fromEntries(CV_TEXT_FIELDS.map((k) => [k, ""])) as Record<CvTextField, string>),
    passport: { number: "", dateOfIssue: "", dateOfExpiry: "", placeOfIssue: "" },
    abroadExperience: [],
    indiaExperience: [],
    declarationPlace: "",
  };
}

const text = (form: FormData, key: string): string => {
  const value = form.get(key);
  return typeof value === "string" ? value : "";
};

/**
 * Posted form → the input of `resumeDetailsSchema`. Experience rows are read by index (at most MAX_EXPERIENCE_ROWS
 * per group); rows left completely blank are dropped, so an untouched empty row never becomes an error. The
 * declaration is included only while its box is ticked.
 */
export function cvFormToDetailsInput(form: FormData): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const key of CV_TEXT_FIELDS) out[key] = text(form, key);
  out.passport = Object.fromEntries(CV_PASSPORT_FIELDS.map((k) => [k, text(form, `passport.${k}`)]));
  for (const group of CV_EXPERIENCE_GROUPS) {
    const rows: Record<string, unknown>[] = [];
    for (let i = 0; i < MAX_EXPERIENCE_ROWS; i += 1) {
      const row: Record<string, unknown> = Object.fromEntries(CV_EXPERIENCE_FIELDS.map((k) => [k, text(form, `${group}.${i}.${k}`)]));
      if (CV_EXPERIENCE_FIELDS.every((k) => !(row[k] as string).trim())) continue;
      row.current = text(form, `${group}.${i}.current`) === "true";
      rows.push(row);
    }
    out[group] = rows;
  }
  out.declaration = { include: text(form, "declaration.include") === "true", place: text(form, "declaration.place") };
  return out;
}

/**
 * Posted input index of each row `cvFormToDetailsInput` kept, per group. Blank rows were dropped, so an error on
 * kept row 1 may belong to input row 2: `toInputPath` maps it back.
 */
export function cvRowIndexMap(form: FormData): Record<CvExperienceGroup, number[]> {
  const map = { abroadExperience: [] as number[], indiaExperience: [] as number[] };
  for (const group of CV_EXPERIENCE_GROUPS) {
    for (let i = 0; i < MAX_EXPERIENCE_ROWS; i += 1) {
      if (CV_EXPERIENCE_FIELDS.some((k) => text(form, `${group}.${i}.${k}`).trim())) map[group].push(i);
    }
  }
  return map;
}

/** "abroadExperience.1.to" (index among kept rows) → the same path with the posted input index. */
export function toInputPath(path: string, rows: Record<CvExperienceGroup, number[]>): string {
  const [group, index, ...rest] = path.split(".");
  if ((group === "abroadExperience" || group === "indiaExperience") && index !== undefined && /^\d+$/.test(index)) {
    const posted = rows[group][Number(index)];
    return [group, String(posted ?? index), ...rest].join(".");
  }
  return path;
}

/** Download file name: "CV-Ravi-Kumar.pdf" (letters and digits only; "CV.pdf" when the name has none). */
export function cvFileName(name: string): string {
  const safe = name
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .replace(/[^A-Za-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60);
  return safe ? `CV-${safe}.pdf` : "CV.pdf";
}

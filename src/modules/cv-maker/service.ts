import "server-only";

import type { TFunction } from "@/i18n/server";
import { ActionError, type FieldErrors } from "@/lib/actions";
import type { CandidateSession } from "@/modules/candidates/types";
import { setCandidateResume } from "@/modules/candidates/profile-service";
import { selfActor } from "@/modules/candidates/service";
import { softDeleteFile, storeFile } from "@/modules/files";
import { CV_MAX_EXPERIENCE_YEARS, cvSubmissionSchema, type CvSubmissionResult } from "@/modules/operations/cv-submission-schemas";
import { submitCvSubmission } from "@/modules/operations/cv-submissions";
import { experienceMonths, type ExperiencePeriod } from "@/modules/resume-service/experience";
import { CV_MAKER_PATH } from "@/modules/worker-tools/registry";

import { cvErrorsFromSend, cvErrorsFromZod } from "./i18n";
import { makeCvPdf } from "./pdf";
import { cvFileName, cvFormToDetailsInput, cvMakerDetailsSchema, cvMakerSendSchema, cvRowIndexMap, type CvMakerDetails, type CvMakerSendInput } from "./schemas";

/**
 * Free CV maker services. Nothing is stored while a worker only downloads: the details and photo live in the request.
 * A CV is kept only when the worker sends it to the office (with the consent tick, through the Send your CV service:
 * its honeypot, rate limits, consent and file rules apply) or makes it their People Portal profile CV.
 */

export type CvFormRead<T> = { ok: true; data: T } | { ok: false; fieldErrors: FieldErrors };

/** The posted CV details, validated with the resume layout's own schema; errors translated and keyed by input name. */
export function readCvDetails(form: FormData, t: TFunction): CvFormRead<CvMakerDetails> {
  const parsed = cvMakerDetailsSchema.safeParse(cvFormToDetailsInput(form));
  return parsed.success ? { ok: true, data: parsed.data } : { ok: false, fieldErrors: cvErrorsFromZod(parsed.error, t, cvRowIndexMap(form)) };
}

/** The posted "send to the office" fields (trade, country, consent, honeypot). */
export function readCvSendFields(form: FormData, t: TFunction): CvFormRead<CvMakerSendInput> {
  const value = (key: string) => {
    const v = form.get(key);
    return typeof v === "string" && v.trim() ? v : undefined;
  };
  const parsed = cvMakerSendSchema.safeParse({
    trade: value("trade") ?? "",
    tradeOther: value("tradeOther"),
    preferredCountryCode: value("preferredCountryCode"),
    consentToContact: value("consentToContact"),
    website: value("website"),
  });
  return parsed.success ? { ok: true, data: parsed.data } : { ok: false, fieldErrors: cvErrorsFromZod(parsed.error, t, { abroadExperience: [], indiaExperience: [] }) };
}

/** Whole years of a group of rows for the Send your CV figures (blank when no rows). */
function wholeYears(rows: readonly ExperiencePeriod[], today: Date): number | undefined {
  if (!rows.length) return undefined;
  return Math.min(CV_MAX_EXPERIENCE_YEARS, Math.floor(experienceMonths(rows, today) / 12));
}

/**
 * Send the made CV to the office: a new CV in "Received" (Applicants and CVs) with the PDF attached, exactly like
 * the Send your CV form (the existing cv.received alert goes to staff). Experience years come from the rows; the
 * passport number goes only when the worker typed it. Errors come back translated and keyed by the CV maker inputs.
 */
export async function sendCvToOffice(details: CvMakerDetails, send: CvMakerSendInput, photoJpeg: Uint8Array | null, meta: { ipHash: string | null }, t: TFunction): Promise<CvSubmissionResult> {
  const today = new Date();
  const input = cvSubmissionSchema.safeParse({
    name: details.name,
    phone: details.contactPhone,
    trade: send.trade,
    tradeOther: send.tradeOther,
    email: details.email,
    experienceAbroadYears: wholeYears(details.abroadExperience, today),
    experienceIndiaYears: wholeYears(details.indiaExperience, today),
    preferredCountryCode: send.preferredCountryCode,
    passportNumber: details.passport.number,
    passportExpiry: details.passport.dateOfExpiry,
    candidateNotes: `Made with the free CV maker. Post applied for: ${details.postAppliedFor}`.slice(0, 1000),
    consentToContact: send.consentToContact,
    website: send.website,
  });
  if (!input.success) {
    const fieldErrors: FieldErrors = {};
    for (const issue of input.error.issues) (fieldErrors[String(issue.path[0] ?? "_form")] ??= []).push(issue.message);
    throw new ActionError(t("error.check"), { fieldErrors: cvErrorsFromSend(fieldErrors, t) });
  }
  const pdf = await makeCvPdf(details, photoJpeg);
  try {
    return await submitCvSubmission(input.data, { data: pdf, name: cvFileName(details.name), type: "application/pdf" }, { ipHash: meta.ipHash, sourcePage: CV_MAKER_PATH });
  } catch (error) {
    if (error instanceof ActionError) {
      if (error.code === "rate_limited") throw new ActionError(t("error.sendRateLimited"), { code: "rate_limited" });
      throw new ActionError(t("error.check"), { code: error.code, fieldErrors: cvErrorsFromSend(error.fieldErrors, t) });
    }
    throw error;
  }
}

/**
 * Make the CV the worker's People Portal profile CV (replaces the uploaded one; employers' access to the old file
 * ends). The PDF is built here from the submitted fields, never taken from the browser. Stored as purpose `resume`,
 * owned by the worker.
 */
export async function saveCvToProfile(session: CandidateSession, details: CvMakerDetails, photoJpeg: Uint8Array | null): Promise<void> {
  const pdf = await makeCvPdf(details, photoJpeg);
  const file = await storeFile({ purpose: "resume", ownerUserId: session.user.id, data: pdf, originalName: cvFileName(details.name), declaredMimeType: "application/pdf" });
  try {
    await setCandidateResume(selfActor(session), file.id);
  } catch (error) {
    await softDeleteFile(file.id, { actorUserId: session.user.id, reason: "Profile CV not saved" }).catch(() => undefined);
    throw error;
  }
}

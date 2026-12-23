import "server-only";

import type { z } from "zod";

import { DEFAULT_LOCALE, isLocale, translate, type Locale } from "@/i18n/config";
import { MESSAGES } from "@/i18n/messages";
import { getLocale, type TFunction } from "@/i18n/server";
import type { FieldErrors } from "@/lib/actions";
import { overrideT } from "@/modules/public-text/runtime";

import { CV_TEXT_FIELDS, MARITAL_STATUS_OPTIONS, MAX_EXPERIENCE_ROWS, toInputPath, type CvExperienceGroup } from "./schemas";
import type { CvMakerLabels } from "./types";

/**
 * Translator and client label props of /tools/cv-maker and /talent/cv-maker (the worker-cv-maker namespace,
 * server-side only, editable in Website text). `?lang=en|hi|te` picks the page language as on the other worker
 * tools; otherwise the saved People Portal language. Odia and Arabic visitors see English. The PDF itself is always
 * English and does not use these words.
 */
function cvMakerT(locale: Locale): TFunction {
  const messages = MESSAGES[locale]["worker-cv-maker"];
  const fallback = MESSAGES[DEFAULT_LOCALE]["worker-cv-maker"];
  return (key, vars) => translate(messages, fallback, key, vars, locale);
}

export async function getCvMakerT(langParam?: string | string[] | null): Promise<{ t: TFunction; locale: Locale }> {
  const requested = Array.isArray(langParam) ? langParam[0] : (langParam ?? undefined);
  const locale: Locale = isLocale(requested) ? requested : await getLocale();
  return { t: await overrideT(cvMakerT(locale), "worker-cv-maker", locale), locale };
}

const HINTED_FIELDS = ["postAppliedFor", "name", "languages", "technicalQualification", "contactPhone", "permanentAddress"] as const;

export function cvMakerLabels(t: TFunction): CvMakerLabels {
  return {
    formTitle: t("form.title"),
    intro: t("form.intro"),
    englishNote: t("form.englishNote"),
    requiredNote: t("form.requiredNote"),
    sections: {
      post: t("section.post"),
      about: t("section.about"),
      contact: t("section.contact"),
      passport: t("section.passport"),
      abroad: t("section.abroad"),
      india: t("section.india"),
      photo: t("section.photo"),
      declaration: t("section.declaration"),
    },
    passportHint: t("section.passportHint"),
    experienceHint: t("section.experienceHint"),
    fields: Object.fromEntries(CV_TEXT_FIELDS.map((k) => [k, t(`field.${k}`)])) as CvMakerLabels["fields"],
    hints: Object.fromEntries(HINTED_FIELDS.map((k) => [k, t(`hint.${k}`)])),
    maritalChoose: t("marital.choose"),
    marital: Object.fromEntries(MARITAL_STATUS_OPTIONS.map((v) => [v, t(`marital.${v.toLowerCase()}`)])),
    passport: { number: t("passport.number"), dateOfIssue: t("passport.dateOfIssue"), dateOfExpiry: t("passport.dateOfExpiry"), placeOfIssue: t("passport.placeOfIssue") },
    row: {
      title: t("row.title"),
      organisation: t("row.organisation"),
      location: t("row.location"),
      from: t("row.from"),
      to: t("row.to"),
      current: t("row.current"),
      designation: t("row.designation"),
      add: t("row.add"),
      remove: t("row.remove"),
      none: t("row.none"),
      max: t("row.max", { max: MAX_EXPERIENCE_ROWS }),
    },
    photo: {
      label: t("photo.label"),
      hint: t("photo.hint"),
      remove: t("photo.remove"),
      useProfile: t("photo.useProfile"),
      noProfilePhoto: t("photo.noProfilePhoto"),
      profileLink: t("photo.profileLink"),
      tooLarge: t("error.photoTooLarge"),
    },
    declaration: { include: t("declaration.include"), place: t("declaration.place") },
    download: { button: t("download.button"), pending: t("download.pending"), done: t("download.done") },
    send: {
      title: t("send.title"),
      intro: t("send.intro"),
      trade: t("send.trade"),
      chooseTrade: t("send.chooseTrade"),
      otherTrade: t("send.otherTrade"),
      tradeOther: t("send.tradeOther"),
      country: t("send.country"),
      anyCountry: t("send.anyCountry"),
      consent: t("send.consent"),
      privacyLink: t("send.privacyLink"),
      button: t("send.button"),
      pending: t("send.pending"),
      free: t("send.free"),
      sentTitle: t("send.sentTitle"),
      sentText: t("send.sentText"),
      statusLink: t("send.statusLink"),
    },
    save: {
      button: t("save.button"),
      confirmTitle: t("save.confirmTitle"),
      confirmText: t("save.confirmText"),
      confirm: t("save.confirm"),
      cancel: t("save.cancel"),
      pending: t("save.pending"),
      done: t("save.done"),
    },
    errors: { summaryTitle: t("error.summaryTitle"), network: t("error.network"), server: t("error.server") },
  };
}

/** Error words per input (last part of its name); anything else gets the generic "check this" line. */
const ERROR_KEYS = new Set([
  "postAppliedFor",
  "name",
  "dateOfBirth",
  "contactPhone",
  "alternatePhone",
  "email",
  "number",
  "dateOfIssue",
  "dateOfExpiry",
  "organisation",
  "from",
  "to",
  "designation",
  "trade",
  "tradeOther",
  "preferredCountryCode",
  "consentToContact",
]);

function messageFor(path: string, t: TFunction, tooLong = false): string {
  if (tooLong) return t("error.tooLong");
  const leaf = path.split(".").at(-1) ?? "";
  return ERROR_KEYS.has(leaf) ? t(`error.${leaf}`) : t("error.field");
}

/** Zod issues of the posted details or send fields → translated errors keyed by input name. */
export function cvErrorsFromZod(error: z.ZodError, t: TFunction, rows: Record<CvExperienceGroup, number[]>): FieldErrors {
  const out: FieldErrors = {};
  for (const issue of error.issues) {
    const path = toInputPath(issue.path.map(String).join("."), rows) || "_form";
    out[path] ??= [messageFor(path, t, issue.code === "too_big")];
  }
  return out;
}

/** Send your CV field names → the CV maker's input names. */
const SEND_FIELD_INPUTS: Record<string, string> = { phone: "contactPhone", passportNumber: "passport.number", passportExpiry: "passport.dateOfExpiry", name: "name" };

/** Field errors raised by the Send your CV service → translated errors keyed by the CV maker's input names. */
export function cvErrorsFromSend(fieldErrors: FieldErrors | undefined, t: TFunction): FieldErrors {
  const out: FieldErrors = {};
  for (const key of Object.keys(fieldErrors ?? {})) {
    const path = SEND_FIELD_INPUTS[key] ?? key;
    out[path] = [messageFor(path, t)];
  }
  return out;
}

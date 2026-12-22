import "server-only";

import { DEFAULT_LOCALE, isLocale, translate, type Locale } from "@/i18n/config";
import { MESSAGES } from "@/i18n/messages";
import { getLocale, type TFunction } from "@/i18n/server";

import type { SignupFormLabels } from "./types";

/**
 * Translator and form labels of the student sign-up page (/drive/<token>). The campus-drive namespace is server-side
 * only (en, hi, te); `?lang=` picks the page language without changing the visitor's saved choice, otherwise the saved
 * People Portal language. Odia and Arabic visitors see English.
 */
export function campusDriveT(locale: Locale): TFunction {
  const messages = MESSAGES[locale]["campus-drive"];
  const fallback = MESSAGES[DEFAULT_LOCALE]["campus-drive"];
  return (key, vars) => translate(messages, fallback, key, vars, locale);
}

export async function getCampusDriveT(langParam?: string | string[]): Promise<{ t: TFunction; locale: Locale }> {
  const requested = Array.isArray(langParam) ? langParam[0] : langParam;
  const locale: Locale = isLocale(requested) ? requested : await getLocale();
  return { t: campusDriveT(locale), locale };
}

export function signupFormLabels(t: TFunction): SignupFormLabels {
  return {
    title: t("form.title"),
    fullName: t("form.fullName"),
    phone: t("form.phone"),
    phoneHint: t("form.phoneHint"),
    trade: t("form.trade"),
    tradeChoose: t("form.tradeChoose"),
    tradeOther: t("form.tradeOther"),
    tradeOtherHint: t("form.tradeOtherHint"),
    course: t("form.course"),
    courseHint: t("form.courseHint"),
    optional: t("form.optional"),
    adult: t("form.adult"),
    consent: t("form.consent"),
    share: t("form.share"),
    shareHint: t("form.shareHint"),
    privacy: t("form.privacy"),
    submit: t("form.submit"),
    sending: t("form.sending"),
    done: { title: t("done.title"), text: t("done.text"), updated: t("done.updated") },
    minor: { title: t("minor.title"), text: t("minor.text") },
    errors: {
      title: t("error.title"),
      fullName: t("error.fullName"),
      phone: t("error.phone"),
      trade: t("error.trade"),
      consent: t("error.consent"),
      rateLimited: t("error.rateLimited"),
      closed: t("error.closed"),
      full: t("error.full"),
      off: t("error.off"),
      generic: t("error.generic"),
    },
  };
}

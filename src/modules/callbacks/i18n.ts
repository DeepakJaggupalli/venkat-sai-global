import "server-only";

import { CALLBACK_LANGUAGES, CALLBACK_TIME_WINDOWS, CALLBACK_TOPICS } from "@/db/schema/callback-requests";
import { DEFAULT_LOCALE, isLocale, LOCALES, translate, type Locale } from "@/i18n/config";
import { MESSAGES } from "@/i18n/messages";
import { getLocale, type TFunction } from "@/i18n/server";
import { overrideT } from "@/modules/public-text/runtime";

import { CALLBACK_PATH } from "./rules";
import type { CallbackFormLabels } from "./types";

/**
 * Translators and client label props of /call-back (the worker-callback namespace is server-side only, like
 * offer-check). `?lang=en|hi|te` picks the page language without changing the visitor's saved choice; otherwise the
 * saved People Portal language. Odia and Arabic visitors see English (en, hi and te only).
 */
export const CALLBACK_LOCALES = LOCALES;

export function callbackT(locale: Locale): TFunction {
  const messages = MESSAGES[locale]["worker-callback"];
  const fallback = MESSAGES[DEFAULT_LOCALE]["worker-callback"];
  return (key, vars) => translate(messages, fallback, key, vars, locale);
}

export async function getCallbackT(langParam?: string | string[]): Promise<{ t: TFunction; locale: Locale }> {
  const requested = Array.isArray(langParam) ? langParam[0] : langParam;
  const locale: Locale = isLocale(requested) ? requested : await getLocale();
  return { t: await overrideT(callbackT(locale), "worker-callback", locale), locale };
}

/** Canonical address of the page in a language (English is the bare path). */
export function canonicalCallbackPath(locale: Locale): string {
  return locale === DEFAULT_LOCALE ? CALLBACK_PATH : `${CALLBACK_PATH}?lang=${locale}`;
}

/** Every label the form island needs, in the page language. {code} and {when} are filled in the browser. */
export function callbackFormLabels(t: TFunction, keepDays: number): CallbackFormLabels {
  return {
    title: t("form.title"),
    name: t("form.name"),
    phone: t("form.phone"),
    phoneHint: t("form.phoneHint"),
    window: t("form.window"),
    windowHint: t("form.windowHint"),
    language: t("form.language"),
    topic: t("form.topic"),
    consent: t("form.consent", { days: keepDays }),
    privacy: t("form.privacy"),
    minor: t("form.minor"),
    submit: t("form.submit"),
    sending: t("form.sending"),
    windows: CALLBACK_TIME_WINDOWS.map((value) => ({ value, label: t(`window.${value}`) })),
    languages: CALLBACK_LANGUAGES.map((value) => ({ value, label: t(`speak.${value}`) })),
    topics: CALLBACK_TOPICS.map((value) => ({ value, label: t(`topic.${value}`) })),
    windowWords: Object.fromEntries(CALLBACK_TIME_WINDOWS.map((value) => [value, t(`windowWords.${value}`)])) as CallbackFormLabels["windowWords"],
    done: {
      title: t("done.title"),
      reference: t("done.reference"),
      when: t("done.when"),
      noCode: t("done.noCode"),
      retry: t("done.retry"),
    },
    errors: {
      title: t("error.title"),
      name: t("error.name"),
      phone: t("error.phone"),
      window: t("error.window"),
      language: t("error.language"),
      topic: t("error.topic"),
      consent: t("error.consent"),
      rateLimited: t("error.rateLimited"),
      off: t("error.off"),
      generic: t("error.generic"),
    },
  };
}

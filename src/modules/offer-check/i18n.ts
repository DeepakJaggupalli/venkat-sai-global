import "server-only";

import { DEFAULT_LOCALE, isLocale, LOCALES, translate, type Locale } from "@/i18n/config";
import { MESSAGES } from "@/i18n/messages";
import { getLocale, type TFunction } from "@/i18n/server";
import { overrideT } from "@/modules/public-text/runtime";

import { FLAG_ANSWERS, ITEM_ANSWERS, MAX_MONTHLY_AMOUNT, OFFER_CHECK_PATH, OFFER_FLAG_KEYS, OFFER_ITEM_GROUPS, OFFER_ITEM_KEYS, OFFER_RATE_OLD_DAYS } from "./rules";
import type { ConverterLabels, OfferCheckerLabels, OfferItemGroup, ResultLabels, SendFormLabels } from "./types";

/**
 * Translators and client label props of /check-my-offer (the offer-check namespace is server-side only, like
 * staff-check). `?lang=en|hi|te` picks the language for this page without changing the visitor's saved choice;
 * otherwise the saved People Portal language. Odia and Arabic visitors see English (en, hi and te only).
 */
export const OFFER_CHECK_LOCALES = LOCALES;

export function offerCheckT(locale: Locale): TFunction {
  const messages = MESSAGES[locale]["offer-check"];
  const fallback = MESSAGES[DEFAULT_LOCALE]["offer-check"];
  return (key, vars) => translate(messages, fallback, key, vars, locale);
}

export async function getOfferCheckT(langParam?: string | string[]): Promise<{ t: TFunction; locale: Locale }> {
  const requested = Array.isArray(langParam) ? langParam[0] : langParam;
  const locale: Locale = isLocale(requested) ? requested : await getLocale();
  return { t: await overrideT(offerCheckT(locale), "offer-check", locale), locale };
}

/** Canonical address of the page in a language (English is the bare path). */
export function canonicalOfferCheckPath(locale: Locale): string {
  return locale === DEFAULT_LOCALE ? OFFER_CHECK_PATH : `${OFFER_CHECK_PATH}?lang=${locale}`;
}

const GENERAL_QUESTIONS = ["copy", "language", "signedCopy", "arrival", "help"] as const;

function resultLabels(t: TFunction): ResultLabels {
  return {
    title: t("result.title"),
    empty: t("result.empty"),
    clear: t("result.clear"),
    unanswered: { one: t("result.unanswered_one"), other: t("result.unanswered_other") },
    redTitle: t("result.redTitle"),
    redLabel: t("result.redLabel"),
    checkTitle: t("result.checkTitle"),
    checkLabel: t("result.checkLabel"),
    missingTitle: t("result.missingTitle"),
    unclearTitle: t("result.unclearTitle"),
    allWritten: t("result.allWritten"),
    notGuarantee: t("result.notGuarantee"),
    whatToDo: t("result.whatToDo"),
    askTitle: t("ask.title"),
    askIntro: t("ask.intro"),
    ask: Object.fromEntries(OFFER_ITEM_KEYS.map((k) => [k, t(`ask.${k}`)])) as ResultLabels["ask"],
    askGeneral: GENERAL_QUESTIONS.map((k) => t(`ask.general.${k}`)),
    external: t("link.external"),
    print: t("print"),
  };
}

function converterLabels(t: TFunction): ConverterLabels {
  return {
    title: t("convert.title"),
    intro: t("convert.intro"),
    currency: t("convert.currency"),
    basic: t("convert.basic"),
    allowances: t("convert.allowances"),
    allowancesHint: t("convert.allowancesHint"),
    costs: t("convert.costs"),
    costsHint: t("convert.costsHint"),
    sameCurrency: t("convert.sameCurrency"),
    totalLabel: t("convert.totalLabel"),
    total: t("convert.total"),
    inr: t("convert.inr"),
    rate: t("convert.rate"),
    oldRate: t("convert.oldRate", { days: OFFER_RATE_OLD_DAYS }),
    negative: t("convert.negative"),
    disclaimer: t("convert.disclaimer"),
    invalid: t("convert.invalid", { max: MAX_MONTHLY_AMOUNT.toLocaleString("en-IN") }),
    tooLarge: t("convert.tooLarge", { max: MAX_MONTHLY_AMOUNT.toLocaleString("en-IN") }),
  };
}

function sendFormLabels(t: TFunction, keepDays: number): SendFormLabels {
  return {
    title: t("send.title"),
    intro: t("send.intro"),
    phone: t("send.phone"),
    phoneHint: t("send.phoneHint"),
    phoneAccount: t("send.phoneAccount"),
    name: t("send.name"),
    employer: t("send.employer"),
    comment: t("send.comment"),
    commentHint: t("send.commentHint"),
    optional: t("send.optional"),
    consent: t("send.consent"),
    minor: t("send.minor"),
    keepNote: t("send.keepNote", { days: keepDays }),
    includesSalary: t("send.includesSalary"),
    submit: t("send.submit"),
    sending: t("send.sending"),
    sentTitle: t("send.sentTitle"),
    sent: t("send.sent"),
    sentAccount: t("send.sentAccount"),
    whatsappInstead: t("send.whatsappInstead"),
    whatsappHint: t("send.whatsappHint"),
    whatsappLabel: t("send.whatsappLabel"),
    errors: {
      title: t("send.error.title"),
      consent: t("send.error.consent"),
      phone: t("send.error.phone"),
      answers: t("send.error.answers"),
      rateLimited: t("send.error.rateLimited"),
      off: t("send.error.off"),
      tooLong: t("send.error.tooLong"),
      salary: t("send.error.salary"),
      generic: t("send.error.generic"),
    },
  };
}

/** Every label the checker island needs, in the page language. Placeholders such as {count} are filled in the browser. */
export function checkerLabels(t: TFunction, opts: { keepDays: number }): OfferCheckerLabels {
  return {
    items: {
      title: t("items.title"),
      intro: t("items.intro"),
      groups: Object.fromEntries((Object.keys(OFFER_ITEM_GROUPS) as OfferItemGroup[]).map((g) => [g, t(`group.${g}`)])) as Record<OfferItemGroup, string>,
      answers: Object.fromEntries(ITEM_ANSWERS.map((a) => [a, t(`answer.${a}`)])) as OfferCheckerLabels["items"]["answers"],
      item: Object.fromEntries(OFFER_ITEM_KEYS.map((k) => [k, { label: t(`item.${k}.label`), hint: t(`item.${k}.hint`) }])) as OfferCheckerLabels["items"]["item"],
    },
    flags: {
      title: t("flags.title"),
      intro: t("flags.intro"),
      answers: Object.fromEntries(FLAG_ANSWERS.map((a) => [a, t(`flagAnswer.${a}`)])) as OfferCheckerLabels["flags"]["answers"],
      flag: Object.fromEntries(OFFER_FLAG_KEYS.map((k) => [k, { question: t(`flag.${k}.question`), why: t(`flag.${k}.why`), do: t(`flag.${k}.do`) }])) as OfferCheckerLabels["flags"]["flag"],
    },
    result: resultLabels(t),
    converter: converterLabels(t),
    send: sendFormLabels(t, opts.keepDays),
  };
}

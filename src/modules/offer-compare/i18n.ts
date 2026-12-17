import "server-only";

import { DEFAULT_LOCALE, isLocale, translate, type Locale } from "@/i18n/config";
import { MESSAGES } from "@/i18n/messages";
import { getLocale, type TFunction } from "@/i18n/server";
import { getOfferCheckT } from "@/modules/offer-check/i18n";
import { MAX_MONTHLY_AMOUNT, OFFER_RATE_OLD_DAYS } from "@/modules/offer-check/rules";
import { overrideT } from "@/modules/public-text/runtime";

import { ALLOWANCE_KEYS, FACT_KEYS, NUMBER_BOUNDS, OFFER_SIDES, TRI_ANSWERS, type NumberField } from "./rules";
import type { CompareOffersLabels, CompareRupeeLabels } from "./types";

/**
 * Translator and client label props of /tools/compare-offers and /talent/saved/compare (the worker-compare namespace,
 * server-side only, editable in Website text). `?lang=en|hi|te` picks the page language as on the other worker tools;
 * otherwise the saved People Portal language. Odia and Arabic visitors see English. The exchange-rate lines (rate,
 * old rate, bank-rate disclaimer) are the offer checker's own words, reused, never copied.
 */
function workerCompareT(locale: Locale): TFunction {
  const messages = MESSAGES[locale]["worker-compare"];
  const fallback = MESSAGES[DEFAULT_LOCALE]["worker-compare"];
  return (key, vars) => translate(messages, fallback, key, vars, locale);
}

export async function getWorkerCompareT(langParam?: string | string[]): Promise<{ t: TFunction; locale: Locale }> {
  const requested = Array.isArray(langParam) ? langParam[0] : langParam;
  const locale: Locale = isLocale(requested) ? requested : await getLocale();
  return { t: await overrideT(workerCompareT(locale), "worker-compare", locale), locale };
}

const NUMBER_FIELDS = Object.keys(NUMBER_BOUNDS) as NumberField[];
const pick = <K extends string>(keys: readonly K[], t: TFunction, prefix: string, vars?: (k: K) => Record<string, string | number>) =>
  Object.fromEntries(keys.map((k) => [k, t(`${prefix}.${k}`, vars?.(k))])) as Record<K, string>;

/** Rupee lines shared by both pages; the rate, old-rate and disclaimer texts come from the offer checker. */
export async function compareRupeeLabels(t: TFunction, locale: Locale): Promise<CompareRupeeLabels> {
  const { t: offerT } = await getOfferCheckT(locale);
  return {
    rowHeader: t("rupees.rowHeader"),
    about: t("rupees.about"),
    rate: offerT("convert.rate"),
    oldRate: offerT("convert.oldRate", { days: OFFER_RATE_OLD_DAYS }),
    noRate: t("rupees.noRate"),
    notAdded: t("rupees.notAdded"),
    disclaimer: offerT("convert.disclaimer"),
  };
}

export async function compareOffersLabels(t: TFunction, locale: Locale): Promise<CompareOffersLabels> {
  return {
    offer: pick(OFFER_SIDES, t, "offer"),
    formTitle: t("form.title"),
    formIntro: t("form.intro"),
    name: t("form.name"),
    nameHint: t("form.nameHint"),
    country: t("form.country"),
    countryNone: t("form.countryNone"),
    currency: t("form.currency"),
    currencyHint: t("form.currencyHint"),
    basic: t("form.basic"),
    allowancesLegend: t("form.allowancesLegend"),
    allowancesHint: t("form.allowancesHint"),
    allowances: pick(ALLOWANCE_KEYS, t, "form.allowance"),
    costs: t("form.costs"),
    costsHint: t("form.costsHint"),
    numbers: pick(NUMBER_FIELDS, t, "form.number"),
    numberHints: pick(NUMBER_FIELDS, t, "form.numberHint"),
    facts: pick(FACT_KEYS, t, "fact"),
    answers: pick(TRI_ANSWERS, t, "answer"),
    optional: t("form.optional"),
    invalidAmount: t("form.invalidAmount", { max: MAX_MONTHLY_AMOUNT.toLocaleString("en-IN") }),
    invalidNumbers: pick(NUMBER_FIELDS, t, "form.invalidNumber", (k) => ({ min: NUMBER_BOUNDS[k].min, max: NUMBER_BOUNDS[k].max })),
    errorsFound: t("form.errorsFound"),
    result: {
      title: t("result.title"),
      empty: t("result.empty"),
      updated: t("result.updated"),
      caption: t("result.caption"),
      rowHeader: t("result.rowHeader"),
      takeHome: t("result.takeHome"),
      perMonth: t("result.perMonth"),
      perHour: t("result.perHour"),
      perHourValue: t("result.perHourValue"),
      perHourNote: t("result.perHourNote"),
      weekHours: t("result.weekHours"),
      contractTotal: t("result.contractTotal"),
      contractMonths: t("result.contractMonths"),
      leave: t("result.leave"),
      country: t("form.country"),
      currency: t("form.currency"),
      notGiven: t("result.notGiven"),
      higher: t("result.higher"),
      moreLeave: t("result.moreLeave"),
      same: t("result.same"),
      negative: t("result.negative"),
      differentCurrencies: t("result.differentCurrencies"),
      askEmployer: t("result.askEmployer"),
      rupees: await compareRupeeLabels(t, locale),
    },
    checkLink: t("checkLink"),
    share: t("share"),
    shareSr: t("shareSr"),
    shareIntro: t("shareIntro"),
    notGenuine: t("notGenuine"),
  };
}

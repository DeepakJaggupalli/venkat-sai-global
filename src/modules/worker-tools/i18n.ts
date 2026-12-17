import "server-only";

import { DEFAULT_LOCALE, isLocale, LOCALES, translate, type Locale } from "@/i18n/config";
import { MESSAGES } from "@/i18n/messages";
import { getLocale, type TFunction } from "@/i18n/server";
import { overrideT } from "@/modules/public-text/runtime";
import { MAX_MONTHLY_AMOUNT, OFFER_RATE_OLD_DAYS } from "@/modules/offer-check/rules";
import { COUNTRIES } from "@/modules/seo-landing/registry";

import { ECR_FINDING_KEYS, ECR_PASSPORTS, ECR_PURPOSES, ECR_SOURCE_KEYS, ECR_VERDICTS } from "./ecr";
import type { CurrencyConverterLabels, EcrCheckerLabels, EcrCountryOption } from "./types";

/**
 * Translators and client label props of /tools, /tools/emigration-clearance and /tools/currency-converter (the
 * worker-tools namespace is server-side only). `?lang=en|hi|te` picks the language for the page without changing the
 * visitor's saved choice; otherwise the saved People Portal language. Odia and Arabic visitors see English.
 */
export const WORKER_TOOLS_LOCALES = LOCALES;

export function workerToolsT(locale: Locale): TFunction {
  const messages = MESSAGES[locale]["worker-tools"];
  const fallback = MESSAGES[DEFAULT_LOCALE]["worker-tools"];
  return (key, vars) => translate(messages, fallback, key, vars, locale);
}

export async function getWorkerToolsT(langParam?: string | string[]): Promise<{ t: TFunction; locale: Locale }> {
  const requested = Array.isArray(langParam) ? langParam[0] : langParam;
  const locale: Locale = isLocale(requested) ? requested : await getLocale();
  return { t: await overrideT(workerToolsT(locale), "worker-tools", locale), locale };
}

/** Canonical address of a worker-tools page in a language (English is the bare path). */
export function canonicalToolsPath(path: string, locale: Locale): string {
  return locale === DEFAULT_LOCALE ? path : `${path}?lang=${locale}`;
}

/** hreflang alternates of a worker-tools page, for generateMetadata. */
export function toolsLanguageAlternates(path: string, absolute: (path: string) => string): Record<string, string> {
  const languages = Object.fromEntries(WORKER_TOOLS_LOCALES.map((code) => [code, absolute(canonicalToolsPath(path, code))]));
  return { ...languages, "x-default": absolute(path) };
}

/**
 * The reviewed country pages as destination choices, named in the page language by the browser's own region names
 * (Intl), so the checker keeps no country list of its own.
 */
export function ecrCountryOptions(intlLocale: string): EcrCountryOption[] {
  let names: Intl.DisplayNames | null = null;
  try {
    names = new Intl.DisplayNames([intlLocale, "en"], { type: "region" });
  } catch {
    names = null;
  }
  return COUNTRIES.map((c) => ({ slug: c.slug, label: names?.of(c.countryCode) ?? c.name, ecr: c.ecr }));
}

export function ecrCheckerLabels(t: TFunction): EcrCheckerLabels {
  return {
    step: t("ecr.step"),
    passport: {
      legend: t("ecr.passport.legend"),
      hint: t("ecr.passport.hint"),
      options: Object.fromEntries(ECR_PASSPORTS.map((k) => [k, t(`ecr.passport.${k}`)])) as EcrCheckerLabels["passport"]["options"],
    },
    destination: { legend: t("ecr.destination.legend"), hint: t("ecr.destination.hint"), other: t("ecr.destination.other") },
    purpose: {
      legend: t("ecr.purpose.legend"),
      hint: t("ecr.purpose.hint"),
      options: Object.fromEntries(ECR_PURPOSES.map((k) => [k, t(`ecr.purpose.${k}`)])) as EcrCheckerLabels["purpose"]["options"],
    },
    empty: t("ecr.empty"),
    resultTitle: t("ecr.resultTitle"),
    verdict: Object.fromEntries(ECR_VERDICTS.map((k) => [k, t(`ecr.verdict.${k}`)])) as EcrCheckerLabels["verdict"],
    finding: Object.fromEntries(ECR_FINDING_KEYS.map((k) => [k, t(`ecr.finding.${k}`)])) as EcrCheckerLabels["finding"],
    sourceLabel: t("ecr.sourceLabel"),
    sources: Object.fromEntries(ECR_SOURCE_KEYS.map((k) => [k, t(`source.${k}`)])) as EcrCheckerLabels["sources"],
    external: t("external"),
    restart: t("ecr.restart"),
    notAdvice: t("ecr.notAdvice"),
  };
}

export function currencyConverterLabels(t: TFunction): CurrencyConverterLabels {
  return {
    currency: t("currency.currency"),
    amount: t("currency.amount"),
    amountHint: t("currency.amountHint"),
    invalid: t("currency.invalid", { max: MAX_MONTHLY_AMOUNT.toLocaleString("en-IN") }),
    resultLabel: t("currency.resultLabel"),
    result: t("currency.result"),
    small: t("currency.small"),
    rounded: t("currency.rounded"),
    rate: t("currency.rate"),
    oldRate: t("currency.oldRate", { days: OFFER_RATE_OLD_DAYS }),
    disclaimer: t("currency.disclaimer"),
    tableTitle: t("currency.tableTitle"),
    tableCurrency: t("currency.tableCurrency"),
    tableRate: t("currency.tableRate"),
    tableSetOn: t("currency.tableSetOn"),
  };
}

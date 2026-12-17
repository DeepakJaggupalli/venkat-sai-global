import "server-only";

import { DEFAULT_LOCALE, isLocale, translate, type Locale } from "@/i18n/config";
import { MESSAGES } from "@/i18n/messages";
import { getLocale, type TFunction } from "@/i18n/server";
import { overrideT } from "@/modules/public-text/runtime";
import { COUNTRIES, GULF_SLUGS } from "@/modules/seo-landing/registry";

import type { TimeConverterLabels, TimeCountryOption } from "./types";
import { isGulfCountryCode } from "./zones";

/**
 * Translator and client label props of /tools/time-converter (the worker-time namespace, server-side only, editable
 * in Website text). `?lang=en|hi|te` picks the page language as on the other worker tools; otherwise the saved People
 * Portal language. Odia and Arabic visitors see English. The shared lines (home, print, language switch, never pay)
 * come from the worker-tools namespace through getWorkerToolsT.
 */
function timeConverterT(locale: Locale): TFunction {
  const messages = MESSAGES[locale]["worker-time"];
  const fallback = MESSAGES[DEFAULT_LOCALE]["worker-time"];
  return (key, vars) => translate(messages, fallback, key, vars, locale);
}

export async function getTimeConverterT(langParam?: string | string[]): Promise<{ t: TFunction; locale: Locale }> {
  const requested = Array.isArray(langParam) ? langParam[0] : langParam;
  const locale: Locale = isLocale(requested) ? requested : await getLocale();
  return { t: await overrideT(timeConverterT(locale), "worker-time", locale), locale };
}

/** The Gulf countries of the reviewed country pages, named in the page language by Intl region names. */
export function timeCountryOptions(intlLocale: string): TimeCountryOption[] {
  let names: Intl.DisplayNames | null = null;
  try {
    names = new Intl.DisplayNames([intlLocale, "en"], { type: "region" });
  } catch {
    names = null;
  }
  return COUNTRIES.flatMap((c) => (GULF_SLUGS.has(c.slug) && isGulfCountryCode(c.countryCode) ? [{ code: c.countryCode, label: names?.of(c.countryCode) ?? c.name }] : []));
}

export function timeConverterLabels(t: TFunction): TimeConverterLabels {
  return {
    india: t("india"),
    clocks: {
      title: t("clocks.title"),
      note: t("clocks.note"),
      sameAsIndia: t("clocks.sameAsIndia"),
      ahead: t("clocks.ahead"),
      behind: t("clocks.behind"),
      clock24: t("clocks.clock24"),
    },
    duration: { hours: t("duration.hours"), minutes: t("duration.minutes"), hoursMinutes: t("duration.hoursMinutes") },
    country: { legend: t("country.legend"), hint: t("country.hint") },
    convert: {
      title: t("convert.title"),
      intro: t("convert.intro"),
      directionLegend: t("convert.directionLegend"),
      fromIndia: t("convert.fromIndia"),
      toIndia: t("convert.toIndia"),
      time: t("convert.time"),
      timeHint: t("convert.timeHint"),
      invalid: t("convert.invalid"),
      empty: t("convert.empty"),
      result: t("convert.result"),
      nextDay: t("convert.nextDay"),
      previousDay: t("convert.previousDay"),
    },
    calls: {
      title: t("calls.title"),
      intro: t("calls.intro"),
      workFrom: t("calls.workFrom"),
      workUntil: t("calls.workUntil"),
      workHint: t("calls.workHint"),
      sleepFrom: t("calls.sleepFrom"),
      sleepHint: t("calls.sleepHint"),
      familyFrom: t("calls.familyFrom"),
      familyUntil: t("calls.familyUntil"),
      familyHint: t("calls.familyHint"),
      invalidTime: t("calls.invalidTime"),
      sameTimes: t("calls.sameTimes"),
      empty: t("calls.empty"),
      resultsTitle: t("calls.resultsTitle"),
      rangeWorker: t("calls.rangeWorker"),
      rangeIndia: t("calls.rangeIndia"),
      length: t("calls.length"),
      now: t("calls.now"),
      none: t("calls.none"),
      tip: t("calls.tip"),
    },
  };
}

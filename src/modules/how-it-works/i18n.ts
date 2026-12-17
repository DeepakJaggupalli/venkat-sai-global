import "server-only";

import { talentLinkOn } from "@/app/talent/_lib/link-features";
import type { FeatureKey } from "@/config/features";
import { DEFAULT_LOCALE, isLocale, LOCALES, translate, type Locale } from "@/i18n/config";
import { MESSAGES } from "@/i18n/messages";
import { getLocale, type TFunction } from "@/i18n/server";
import { overrideT } from "@/modules/public-text/runtime";

import { JOURNEY_STEPS, journeyLinkHref } from "./steps";
import type { JourneyStepsLabels, JourneyStepView } from "./types";

/**
 * Translators of the journey (worker-journey namespace, server-side only): the /how-it-works page, the homepage
 * section and the People Portal card. English, Hindi and Telugu; staff edits in Website text (scope
 * worker-journey) win over the code text.
 */
export const JOURNEY_LOCALES = LOCALES;

function journeyCodeT(locale: Locale): TFunction {
  const messages = MESSAGES[locale]["worker-journey"];
  const fallback = MESSAGES[DEFAULT_LOCALE]["worker-journey"];
  return (key, vars) => translate(messages, fallback, key, vars, locale);
}

/** The translator for one language, with the Website text edits applied. */
export async function journeyT(locale: Locale): Promise<TFunction> {
  return overrideT(journeyCodeT(locale), "worker-journey", locale);
}

/**
 * The page language: `?lang=en|hi|te` for this page only (the visitor's saved choice is not changed), otherwise the
 * saved People Portal language.
 */
export async function getJourneyT(langParam?: string | string[]): Promise<{ t: TFunction; locale: Locale }> {
  const requested = Array.isArray(langParam) ? langParam[0] : langParam;
  const locale: Locale = isLocale(requested) ? requested : await getLocale();
  return { t: await journeyT(locale), locale };
}

/**
 * The seven steps in a language. Links to pages that are switched off (public pages and People Portal pages alike)
 * are left out; `withLinks: false` (compact timelines) skips them altogether.
 */
export function journeyStepViews(t: TFunction, locale: Locale, on: ReadonlySet<FeatureKey>, { withLinks = true }: { withLinks?: boolean } = {}): JourneyStepView[] {
  return JOURNEY_STEPS.map((step, i) => ({
    key: step.key,
    icon: step.icon,
    label: t("step.label", { n: i + 1 }),
    title: t(`step.${step.key}.title`),
    short: t(`step.${step.key}.short`),
    text: t(`step.${step.key}.text`),
    ready: Array.from({ length: step.ready }, (_, r) => t(`step.${step.key}.ready.${r + 1}`)).filter((line) => line.trim() !== ""),
    links: withLinks
      ? step.links
          .filter((link) => link.external || talentLinkOn(on, link.href))
          .map((link) => ({ id: link.id, href: link.external ? link.href : journeyLinkHref(link, locale), label: t(`link.${link.id}`), external: Boolean(link.external) }))
      : [],
  }));
}

export function journeyStepsLabels(t: TFunction): JourneyStepsLabels {
  return { ready: t("labels.ready"), related: t("labels.related"), external: t("labels.external") };
}

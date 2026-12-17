import "server-only";

import { DEFAULT_LOCALE, translate, type Locale } from "@/i18n/config";
import { MESSAGES } from "@/i18n/messages";
import { getLocale } from "@/i18n/server";

import type { A11yBarLabels } from "./types";

/**
 * Labels of the accessibility bar in the visitor's saved language (English, Hindi or Telugu; the a11y-bar namespace
 * is server-side only, so Odia and Arabic visitors see English). Not a Website text scope.
 */
export async function getA11yBarLabels(): Promise<{ locale: Locale; labels: A11yBarLabels }> {
  const locale = await getLocale();
  const messages = MESSAGES[locale]["a11y-bar"];
  const fallback = MESSAGES[DEFAULT_LOCALE]["a11y-bar"];
  const t = (key: string) => translate(messages, fallback, key, undefined, locale);
  const labels: A11yBarLabels = {
    region: t("region"),
    toggle: t("toggle"),
    textLegend: t("text.legend"),
    textStandard: t("text.standard"),
    textLarge: t("text.large"),
    textLarger: t("text.larger"),
    contrast: t("contrast"),
    reading: t("reading"),
    reset: t("reset"),
    note: t("note"),
    saved: t("announce.saved"),
    resetDone: t("announce.reset"),
  };
  return { locale, labels };
}

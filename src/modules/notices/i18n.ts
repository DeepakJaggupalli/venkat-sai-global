import "server-only";

import { DEFAULT_LOCALE, isLocale, translate } from "@/i18n/config";
import { MESSAGES } from "@/i18n/messages";
import type { TFunction } from "@/i18n/server";

/**
 * Labels of the portal notices card (catalogue `worker-notices`, en/hi/te, server-side only; Hindi and Telugu
 * labels await native-speaker review). The notices themselves are typed by staff (src/modules/notices/localize.ts).
 */
export function noticesTranslator(locale: string): TFunction {
  const lang = isLocale(locale) ? locale : DEFAULT_LOCALE;
  const messages = MESSAGES[lang]["worker-notices"];
  const fallback = MESSAGES[DEFAULT_LOCALE]["worker-notices"];
  return (key, vars) => translate(messages, fallback, key, vars, lang);
}

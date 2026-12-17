import "server-only";

import { cookies } from "next/headers";
import { cache } from "react";

import { DEFAULT_LOCALE, isLocale, isPublicLocale, LOCALE_COOKIE, PUBLIC_LOCALE_COOKIE, translate, type Locale, type Messages, type Namespace, type PublicLocale } from "./config";
import { MESSAGES } from "./messages";

/** Current locale: cookie (set by the language switcher / on sign-in from users.locale) → default. */
export const getLocale = cache(async (): Promise<Locale> => {
  const jar = await cookies();
  const value = jar.get(LOCALE_COOKIE)?.value;
  return isLocale(value) ? value : DEFAULT_LOCALE;
});

/** Saved language for the translated public pages: a public-only choice (Odia / Arabic) → getLocale(). */
export const getPublicLocale = cache(async (): Promise<PublicLocale> => {
  const value = (await cookies()).get(PUBLIC_LOCALE_COOKIE)?.value;
  return isPublicLocale(value) ? value : getLocale();
});

export type TFunction = (key: string, vars?: Record<string, string | number>) => string;

/**
 * Server-side translator for a namespace:
 *   const t = await getT("talent-profile");
 *   t("title")  ·  t("skills.count", { count: 3 })
 * Missing keys fall back to English, then to the key itself.
 */
export async function getT(namespace: Namespace): Promise<TFunction> {
  const locale = await getLocale();
  const messages = MESSAGES[locale]?.[namespace] ?? {};
  const fallback = MESSAGES[DEFAULT_LOCALE][namespace] ?? {};
  return (await import("@/modules/public-text/runtime")).overrideT((key, vars) => translate(messages, fallback, key, vars, locale), namespace, locale);
}

/** Messages to hand to <I18nProvider> for client components (merged with English fallback). */
export async function getClientMessages(namespaces: Namespace[]): Promise<{ locale: Locale; messages: Partial<Record<Namespace, Messages>> }> {
  const locale = await getLocale();
  const messages: Partial<Record<Namespace, Messages>> = {};
  for (const ns of namespaces) {
    messages[ns] = { ...(MESSAGES[DEFAULT_LOCALE][ns] ?? {}), ...(MESSAGES[locale]?.[ns] ?? {}) };
  }
  return { locale, messages };
}

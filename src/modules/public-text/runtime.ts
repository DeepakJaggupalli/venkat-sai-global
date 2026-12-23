import "server-only";

import { eq } from "drizzle-orm";
import { cookies, headers } from "next/headers";
import { cache, type ReactNode } from "react";

import { db } from "@/db";
import { publicTextOverrides, type PublicTextLocale } from "@/db/schema/public-text";
import { DEFAULT_LOCALE, isLocale, isPublicLocale, LOCALE_COOKIE, PUBLIC_LOCALE_COOKIE, translate, type PublicLocale } from "@/i18n/config";
import { MESSAGES } from "@/i18n/messages";
import { logger } from "@/lib/logger";
import { enabledFeatures } from "@/modules/settings/feature-gate";

import { previewUntil } from "./preview";
import { findScope, heroScopeForPath, isEditableNamespace, isTextLocale } from "./scopes";

/**
 * The override layer of the public pages (switch site.text_overrides; heroes site.text_overrides_heroes; body scopes
 * their own switch; staff draft preview site.text_preview). Translators keep building the code text; this module only
 * wraps their result:
 *   getT / the page translators      overrideT(t, namespace, locale)
 *   getMarketingT                    overrideMarketingT(mt)   (keeps `.locale`)
 *   PageHero                         heroOverrides({ title, eyebrow, intro })
 *   landing pages, Contact, FAQs     bodyText("page:<path>") → tx(key)
 * No override (or a switch off, or Odia / Arabic, or the database not reachable) = the translator unchanged.
 * Must not import "@/i18n/server": getT loads this module with a dynamic import.
 */

type Translator = (key: string, vars?: Record<string, string | number>) => string;
type ScopeTexts = ReadonlyMap<PublicTextLocale, ReadonlyMap<string, string>>;

const NO_TEXTS: ScopeTexts = new Map();

/** Every override of a scope for this request: live text, or for a previewing staff member draft ?? live. */
const scopeTexts = cache(async (scope: string): Promise<ScopeTexts> => {
  const on = await enabledFeatures();
  if (!on.has("site.text_overrides")) return NO_TEXTS;
  if (scope.startsWith("page:")) {
    const entry = findScope(scope);
    if (!on.has(entry?.kind === "body" ? entry.feature : "site.text_overrides_heroes")) return NO_TEXTS;
  }
  try {
    // Background work (npm run worker: Telegram alerts, care pushes) has no request cookies: no preview, live text.
    const preview = on.has("site.text_preview") && (await previewUntil().catch(() => null)) !== null;
    const rows = await db
      .select({ key: publicTextOverrides.key, locale: publicTextOverrides.locale, value: publicTextOverrides.value, draftValue: publicTextOverrides.draftValue })
      .from(publicTextOverrides)
      .where(eq(publicTextOverrides.scope, scope));
    const out = new Map<PublicTextLocale, Map<string, string>>();
    for (const row of rows) {
      const text = preview ? (row.draftValue ?? row.value) : row.value;
      if (text === null) continue;
      const forLocale = out.get(row.locale) ?? new Map<string, string>();
      forLocale.set(row.key, text);
      out.set(row.locale, forLocale);
    }
    return out;
  } catch (error) {
    logger.warn("Website text overrides could not be read; showing the original text", { scope, error });
    return NO_TEXTS;
  }
});

/** Overrides of one scope in one language (empty when none, or when the switches are off). */
export async function loadLiveOverrides(scope: string, locale: string): Promise<ReadonlyMap<string, string>> {
  if (!isTextLocale(locale)) return new Map();
  return (await scopeTexts(scope)).get(locale) ?? new Map();
}

/**
 * Wraps a namespace translator: the overrides of the language on top of its code text, with English (code text plus
 * English overrides) as the fallback, through the same translate() so placeholders and plurals behave as before.
 */
export async function overrideT(t: Translator, scope: string, locale: string): Promise<Translator> {
  if (!isEditableNamespace(scope) || !isTextLocale(locale)) return t;
  const texts = await scopeTexts(scope);
  const own = texts.get(locale);
  const english = texts.get(DEFAULT_LOCALE);
  if (!own?.size && !english?.size) return t;
  const code = MESSAGES[locale][scope];
  const codeEnglish = MESSAGES[DEFAULT_LOCALE][scope];
  const messages = own?.size ? { ...code, ...Object.fromEntries(own) } : code;
  const fallback = english?.size ? { ...codeEnglish, ...Object.fromEntries(english) } : codeEnglish;
  return (key, vars) => translate(messages, fallback, key, vars, locale);
}

/** overrideT for several translators of one page at once, e.g. { t: "staff-check", tSafety: "public-safety" }. */
export async function overrideEach<K extends string>(translators: Record<K, Translator>, scopes: Record<K, string>, locale: string): Promise<Record<K, Translator>> {
  const keys = Object.keys(translators) as K[];
  const wrapped = await Promise.all(keys.map((k) => overrideT(translators[k], scopes[k], locale)));
  return Object.fromEntries(keys.map((k, i) => [k, wrapped[i]!])) as Record<K, Translator>;
}

/** overrideT for the public-marketing translator, keeping its `.locale`. */
export async function overrideMarketingT<T extends Translator & { locale: PublicLocale }>(mt: T): Promise<T> {
  const wrapped = await overrideT(mt, "public-marketing", mt.locale);
  return wrapped === mt ? mt : (Object.assign(wrapped, { locale: mt.locale }) as T);
}

/** Saved language of the visitor for English-only pages (as getPublicLocale, without importing @/i18n/server). */
async function visitorLocale(): Promise<PublicLocale> {
  const jar = await cookies();
  const publicChoice = jar.get(PUBLIC_LOCALE_COOKIE)?.value;
  if (isPublicLocale(publicChoice)) return publicChoice;
  const choice = jar.get(LOCALE_COOKIE)?.value;
  return isLocale(choice) ? choice : DEFAULT_LOCALE;
}

type HeroText = { title: ReactNode; eyebrow?: ReactNode; intro?: ReactNode };

/**
 * The heading block of the current public page with its overrides (scope "page:<path>"). A field is replaced only
 * when the page passes plain text equal to the recorded original (never JSX). Language: the visitor's own override,
 * else the English override (these pages are English), else the code text.
 */
export async function heroOverrides(hero: HeroText): Promise<HeroText> {
  const entry = heroScopeForPath((await headers()).get("x-vsg-pathname"));
  if (!entry) return hero;
  const texts = await scopeTexts(entry.scope);
  if (!texts.size) return hero;
  const locale = await visitorLocale();
  const own = isTextLocale(locale) ? texts.get(locale) : undefined;
  const english = texts.get(DEFAULT_LOCALE);
  const pick = (field: "title" | "eyebrow" | "intro"): ReactNode => {
    const value = hero[field];
    const key = `hero.${field}` as const;
    if (typeof value !== "string" || value !== entry.original[key]) return value;
    return own?.get(key) ?? english?.get(key) ?? value;
  };
  return { title: pick("title"), eyebrow: pick("eyebrow"), intro: pick("intro") };
}

/**
 * The text of a body scope (scope "page:<path>": the landing pages, Contact, FAQs) as a lookup by key. Language as
 * for heroes: the visitor's own override, else the English override, else the recorded original (the page's code
 * text). An unknown key gives "" (pages fall back to their code text). Switch off or no override: the original.
 */
export async function bodyText(scope: `page:${string}`): Promise<(key: string) => string> {
  const entry = findScope(scope);
  const original: Readonly<Record<string, string>> = entry?.kind === "body" ? entry.original : {};
  const fromCode = (key: string): string => (Object.hasOwn(original, key) ? original[key]! : "");
  const texts = entry?.kind === "body" ? await scopeTexts(scope) : NO_TEXTS;
  if (!texts.size) return fromCode;
  const locale = await visitorLocale();
  const own = isTextLocale(locale) ? texts.get(locale) : undefined;
  const english = texts.get(DEFAULT_LOCALE);
  return (key) => own?.get(key) ?? english?.get(key) ?? fromCode(key);
}

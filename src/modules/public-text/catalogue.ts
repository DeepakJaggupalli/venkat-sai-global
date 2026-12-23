import "server-only";

import type { PublicTextLocale } from "@/db/schema/public-text";
import { DEFAULT_LOCALE } from "@/i18n/config";
import { MESSAGES } from "@/i18n/messages";

import { HERO_KEYS, type EditableScope } from "./scopes";

/**
 * The code text behind each editable scope: the message catalogues (src/i18n/messages) for namespace scopes, the
 * recorded English text for page scopes (hero and body: English-only pages have no Hindi or Telugu code text).
 */

/** The recorded English text of a page scope, by key. */
function recorded(entry: Exclude<EditableScope, { kind: "namespace" }>): Readonly<Record<string, string | undefined>> {
  return entry.original;
}

export function scopeKeys(entry: EditableScope): string[] {
  if (entry.kind === "namespace") return Object.keys(MESSAGES[DEFAULT_LOCALE][entry.scope]);
  if (entry.kind === "body") return Object.keys(entry.original);
  return HERO_KEYS.filter((k) => entry.original[k] !== undefined);
}

export function hasKey(entry: EditableScope, key: string): boolean {
  if (entry.kind === "namespace") return Object.hasOwn(MESSAGES[DEFAULT_LOCALE][entry.scope], key);
  return Object.hasOwn(entry.original, key) && recorded(entry)[key] !== undefined;
}

/** Code text of a key in one language, or null when that language has none (the page then shows English). */
export function codeText(entry: EditableScope, key: string, locale: PublicTextLocale): string | null {
  if (entry.kind === "namespace") return MESSAGES[locale][entry.scope][key] ?? null;
  return locale === DEFAULT_LOCALE && Object.hasOwn(entry.original, key) ? (recorded(entry)[key] ?? null) : null;
}

/** What a visitor sees without an override: the language's code text, else the English code text. */
export function codeTextShown(entry: EditableScope, key: string, locale: PublicTextLocale): string | null {
  return codeText(entry, key, locale) ?? codeText(entry, key, DEFAULT_LOCALE);
}

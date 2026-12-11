import "server-only";

import type { DocumentRequestItemKind } from "@/db/schema/document-requests";
import { DEFAULT_LOCALE, isLocale, translate, type Locale, type Namespace } from "@/i18n/config";
import { MESSAGES } from "@/i18n/messages";
import type { TFunction } from "@/i18n/server";
import { cvKindName } from "@/modules/travel-documents/labels";

import type { WhatsappKind } from "./rules";

/**
 * Worker-facing wording in an explicit language: the request's language (link page, WhatsApp text) or ?lang=, not the
 * visitor's cookie. Missing keys fall back to English, then to the key. Item names reuse the worker-travel `cvDoc.*`
 * names so every CV document kind is translated once; a staff title is shown as typed after the translated name.
 */
function namespaceT(namespace: Namespace, locale: Locale): TFunction {
  const messages = MESSAGES[locale]?.[namespace] ?? {};
  const fallback = MESSAGES[DEFAULT_LOCALE][namespace] ?? {};
  return (key, vars) => translate(messages, fallback, key, vars, locale);
}

/** The worker-documents catalogue in a language. */
export function documentsT(locale: Locale): TFunction {
  return namespaceT("worker-documents", locale);
}

/** The worker-travel catalogue in a language (item names, uploader labels). */
export function travelT(locale: Locale): TFunction {
  return namespaceT("worker-travel", locale);
}

/** A supported language, or the fallback (?lang=… from a link, a stored value). */
export function documentsLocale(value: unknown, fallback: Locale = DEFAULT_LOCALE): Locale {
  return typeof value === "string" && isLocale(value) ? value : fallback;
}

/** "Certificate: ITI welder certificate" (translated kind, staff title as typed). */
export function itemName(tTravel: TFunction, item: { kind: DocumentRequestItemKind; title: string | null }): string {
  const kind = cvKindName(tTravel, item.kind);
  return item.title ? `${kind}: ${item.title}` : kind;
}

/** The WhatsApp text staff send, in the request's language. */
export function whatsappText(kind: WhatsappKind, locale: Locale, vars: { name: string; code: string; items: string; date: string; link: string }): string {
  return documentsT(locale)(`whatsapp.${kind}`, vars);
}

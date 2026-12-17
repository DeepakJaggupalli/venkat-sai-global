import "server-only";

import { DEFAULT_LOCALE, isLocale, translate, type Locale } from "@/i18n/config";
import { MESSAGES } from "@/i18n/messages";
import { getLocale, type TFunction } from "@/i18n/server";
import { overrideT } from "@/modules/public-text/runtime";

import type { FlashcardLabels, WordTableLabels } from "./types";

/**
 * Translator and client label props of /tools/english-for-work (the worker-english namespace is server-side only, as
 * worker-tools). `?lang=en|hi|te` picks the page language without changing the visitor's saved choice; otherwise the
 * saved People Portal language. The words themselves always show English, Hindi and Telugu. The owner can edit these
 * words in Website text ("English for work").
 */
export function workEnglishT(locale: Locale): TFunction {
  const messages = MESSAGES[locale]["worker-english"];
  const fallback = MESSAGES[DEFAULT_LOCALE]["worker-english"];
  return (key, vars) => translate(messages, fallback, key, vars, locale);
}

export async function getWorkEnglishT(langParam?: string | string[]): Promise<{ t: TFunction; locale: Locale }> {
  const requested = Array.isArray(langParam) ? langParam[0] : langParam;
  const locale: Locale = isLocale(requested) ? requested : await getLocale();
  return { t: await overrideT(workEnglishT(locale), "worker-english", locale), locale };
}

export function wordTableLabels(t: TFunction): WordTableLabels {
  return { english: t("table.english"), hindi: t("table.hindi"), telugu: t("table.telugu"), say: t("table.say") };
}

export function flashcardLabels(t: TFunction): FlashcardLabels {
  return {
    title: t("cards.title"),
    intro: t("cards.intro"),
    show: t("cards.show"),
    hide: t("cards.hide"),
    previous: t("cards.previous"),
    next: t("cards.next"),
    shuffle: t("cards.shuffle"),
    knew: t("cards.knew"),
    again: t("cards.again"),
    position: t("cards.position"),
    score: t("cards.score"),
    done: t("cards.done"),
    restart: t("cards.restart"),
    hindi: t("table.hindi"),
    telugu: t("table.telugu"),
    say: t("table.say"),
    privacy: t("cards.privacy"),
  };
}

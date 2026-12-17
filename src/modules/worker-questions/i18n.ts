import "server-only";

import { WORKER_QUESTION_MAX, WORKER_QUESTION_TOPICS } from "@/db/schema/worker-questions";
import { DEFAULT_LOCALE, isLocale, LOCALES, translate, type Locale } from "@/i18n/config";
import { MESSAGES } from "@/i18n/messages";
import { getLocale, type TFunction } from "@/i18n/server";
import { overrideT } from "@/modules/public-text/runtime";

import { WORKER_QUESTIONS_PUBLIC_PATH } from "./constants";
import type { AskFormLabels, RemoveLabels } from "./types";

/**
 * Translators and client label props of the worker questions (namespace worker-questions, en / hi / te, server-side
 * only). The People Portal page uses getT (the portal language). /faqs/workers takes `?lang=en|hi|te` for this page
 * without changing the saved choice, otherwise the saved language; Odia and Arabic visitors see English. Both go
 * through the Website text overrides. Hindi and Telugu words await native-speaker review (README).
 */
export const WORKER_QUESTIONS_LOCALES = LOCALES;

function codeT(locale: Locale): TFunction {
  const messages = MESSAGES[locale]["worker-questions"];
  const fallback = MESSAGES[DEFAULT_LOCALE]["worker-questions"];
  return (key, vars) => translate(messages, fallback, key, vars, locale);
}

/** The namespace in one language, with the Website text overrides (e.g. the English card on /faqs). */
export async function workerQuestionsT(locale: Locale): Promise<TFunction> {
  return overrideT(codeT(locale), "worker-questions", locale);
}

/** /faqs/workers: `?lang=` when valid, else the visitor's saved language. */
export async function getPublicQuestionsT(langParam?: string | string[]): Promise<{ t: TFunction; locale: Locale }> {
  const requested = Array.isArray(langParam) ? langParam[0] : langParam;
  const locale: Locale = isLocale(requested) ? requested : await getLocale();
  return { t: await workerQuestionsT(locale), locale };
}

/** Canonical address of the public page in a language (English is the bare path). */
export function canonicalPublicPath(locale: Locale): string {
  return locale === DEFAULT_LOCALE ? WORKER_QUESTIONS_PUBLIC_PATH : `${WORKER_QUESTIONS_PUBLIC_PATH}?lang=${locale}`;
}

export function askFormLabels(t: TFunction, maxOpen: number): AskFormLabels {
  return {
    topic: t("form.topic"),
    topicChoose: t("form.topicChoose"),
    topics: WORKER_QUESTION_TOPICS.map((value) => ({ value, label: t(`topic.${value}`) })),
    question: t("form.question"),
    questionHint: t("form.questionHint", { max: WORKER_QUESTION_MAX }),
    // {count} is filled in the browser.
    counter: t("form.counter", { max: WORKER_QUESTION_MAX }),
    submit: t("form.submit"),
    sending: t("form.sending"),
    sent: t("form.sent"),
    errors: {
      title: t("error.title"),
      topic: t("error.topic"),
      question: t("error.question", { max: WORKER_QUESTION_MAX }),
      tooMany: t("error.tooMany"),
      maxOpen: t("error.maxOpen", { max: maxOpen }),
      off: t("error.off"),
      generic: t("error.generic"),
    },
  };
}

export function removeLabels(t: TFunction, published: boolean): RemoveLabels {
  return {
    remove: t("mine.remove"),
    title: t("mine.removeTitle"),
    body: published ? t("mine.removeBodyPublished") : t("mine.removeBody"),
    confirm: t("mine.remove"),
    cancel: t("mine.cancel"),
    removing: t("mine.removing"),
    removed: t("mine.removed"),
    error: t("mine.removeError"),
  };
}

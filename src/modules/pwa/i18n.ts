import "server-only";

import { intlLocale } from "@/components/jobs/labels";
import { DEFAULT_LOCALE, isLocale, LOCALES, translate, type Locale } from "@/i18n/config";
import { MESSAGES } from "@/i18n/messages";
import { getLocale, type TFunction } from "@/i18n/server";
import { overrideT } from "@/modules/public-text/runtime";

import type { OfflineBannerLabels, OfflineListLabels, SaveOfflineLabels } from "./types";

/**
 * Translators of /app, /offline, the Save for offline card, the offline banner and the People Portal install card
 * (namespace worker-offline, server-side only; Website text scope "Get the app and offline tools", so every translator
 * is wrapped with the staff overrides). `?lang=en|hi|te` picks the page language without changing the visitor's saved
 * choice; otherwise the saved language. Odia and Arabic visitors see English.
 */
export const WORKER_OFFLINE_LOCALES = LOCALES;

function workerOfflineCodeT(locale: Locale): TFunction {
  const messages = MESSAGES[locale]["worker-offline"];
  const fallback = MESSAGES[DEFAULT_LOCALE]["worker-offline"];
  return (key, vars) => translate(messages, fallback, key, vars, locale);
}

export async function workerOfflineT(locale: Locale): Promise<TFunction> {
  return overrideT(workerOfflineCodeT(locale), "worker-offline", locale);
}

export async function getWorkerOfflineT(langParam?: string | string[]): Promise<{ t: TFunction; locale: Locale }> {
  const requested = Array.isArray(langParam) ? langParam[0] : langParam;
  const locale: Locale = isLocale(requested) ? requested : await getLocale();
  return { t: await workerOfflineT(locale), locale };
}

export function saveOfflineLabels(t: TFunction): SaveOfflineLabels {
  return {
    save: t("save.button"),
    update: t("save.update"),
    remove: t("save.remove"),
    savedOn: t("save.savedOn"),
    mayChange: t("mayChange"),
    saving: t("save.saving"),
    done: t("save.done"),
    partial: t("save.partial"),
    failed: t("save.failed"),
    removed: t("save.removed"),
    unsupported: t("save.unsupported"),
    howTo: t("save.howTo"),
  };
}

export function offlineListLabels(t: TFunction): OfflineListLabels {
  return { loading: t("offline.loading"), savedOn: t("offline.savedOn"), none: t("offline.none"), unsupported: t("save.unsupported") };
}

export function offlineBannerLabels(t: TFunction): OfflineBannerLabels {
  return { offline: t("banner.offline"), mayChange: t("mayChange") };
}

/** Banner labels in every People Portal language: the client picks the one of the page it is on. */
export async function offlineBannerLabelsByLocale(): Promise<Record<Locale, OfflineBannerLabels & { intlLocale: string }>> {
  const entries = await Promise.all(LOCALES.map(async (locale) => [locale, { ...offlineBannerLabels(await workerOfflineT(locale)), intlLocale: intlLocale(locale) }] as const));
  return Object.fromEntries(entries) as Record<Locale, OfflineBannerLabels & { intlLocale: string }>;
}

import "server-only";

import type { GetLinkLabels, ShareLinkLabels, WorkerReferErrorLabels } from "@/components/referrals/labels";
import { DEFAULT_LOCALE, translate, type Locale } from "@/i18n/config";
import { MESSAGES } from "@/i18n/messages";
import { getLocale, type TFunction } from "@/i18n/server";
import { resolveCheckinLocale } from "@/modules/checkins/i18n";

import { workerShareHref } from "./attribution";

/**
 * Translations for the worker refer pages (/talent/refer, /checkin/<code>/refer), the home and check-in cards and the
 * WhatsApp share text (catalogue `worker-refer`, en/hi/te; Hindi and Telugu wording awaits native-speaker review).
 * `?lang=` wins on the check-in page, otherwise the saved language (cookie). No reward wording anywhere.
 */

export function referTranslator(locale: Locale): TFunction {
  const messages = MESSAGES[locale]["worker-refer"];
  const fallback = MESSAGES[DEFAULT_LOCALE]["worker-refer"];
  return (key, vars) => translate(messages, fallback, key, vars, locale);
}

/** The saved language, or `?lang=` when given (check-in page). */
export async function getReferT(lang?: string | string[]): Promise<{ t: TFunction; locale: Locale }> {
  const locale = resolveCheckinLocale(lang, await getLocale());
  return { t: referTranslator(locale), locale };
}

/** The WhatsApp message a worker sends to friends, in their language, with the absolute link last. */
export function shareText(t: TFunction, url: string): string {
  return t("share.text", { url });
}

export function shareHref(t: TFunction, url: string): string {
  return workerShareHref(shareText(t, url));
}

export function workerReferErrorLabels(t: TFunction): WorkerReferErrorLabels {
  return {
    rate_limited: t("error.rate_limited"),
    paused: t("error.paused"),
    not_found: t("error.not_found"),
    feature_off: t("error.feature_off"),
    verify_phone: t("error.verify_phone"),
    minor: t("error.minor"),
    generic: t("error.generic"),
  };
}

export function shareLinkLabels(t: TFunction): ShareLinkLabels {
  return {
    title: t("link.title"),
    ready: t("link.ready"),
    copy: t("link.copy"),
    copied: t("link.copied"),
    copiedText: t("link.copiedText"),
    copyFailed: t("link.copyFailed"),
    whatsapp: t("link.whatsapp"),
    opensWhatsApp: t("link.opensWhatsApp"),
    code: t("link.code"),
  };
}

/** Labels of the one-button form; `button` is the portal's "Get my link" or the check-in page's own wording. */
export function getLinkLabels(t: TFunction, opts: { checkin?: boolean } = {}): GetLinkLabels {
  return {
    button: opts.checkin ? t("checkin.button") : t("getLink.button"),
    sending: t("getLink.sending"),
    errors: workerReferErrorLabels(t),
    share: shareLinkLabels(t),
  };
}

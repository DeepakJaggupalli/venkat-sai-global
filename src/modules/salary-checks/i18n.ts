import "server-only";

import type { CheckinErrorLabels } from "@/components/checkins/labels";
import type { SalaryFormLabels, SalaryQuestionLabels } from "@/components/salary-checks/labels";
import { DEFAULT_LOCALE, translate, type Locale } from "@/i18n/config";
import { MESSAGES } from "@/i18n/messages";
import { getLocale, type TFunction } from "@/i18n/server";
import { resolveCheckinLocale } from "@/modules/checkins/i18n";

/**
 * Translations for the worker's salary page (/checkin/<code>/salary), the card on the check-in page and the People
 * Portal salary card (catalogue `worker-salary`, en/hi/te; Hindi and Telugu wording awaits native-speaker review).
 * `?lang=` wins on the salary page, otherwise the saved language (cookie). Odia and Arabic fall back to English, like
 * /checkin. Client forms get plain strings: functions cannot cross to the client.
 */

export function salaryTranslator(locale: Locale): TFunction {
  const messages = MESSAGES[locale]["worker-salary"];
  const fallback = MESSAGES[DEFAULT_LOCALE]["worker-salary"];
  return (key, vars) => translate(messages, fallback, key, vars, locale);
}

export async function getSalaryT(lang?: string | string[]): Promise<{ t: TFunction; locale: Locale }> {
  const locale = resolveCheckinLocale(lang, await getLocale());
  return { t: salaryTranslator(locale), locale };
}

/** The question with its month already filled in (`monthText` from monthLabel in the same language). */
export function salaryQuestionLabels(t: TFunction, monthText: string): SalaryQuestionLabels {
  return {
    question: t("question", { month: monthText }),
    hint: t("hint"),
    answers: { on_time: t("answer.on_time"), late: t("answer.late"), not_paid: t("answer.not_paid"), paid_less: t("answer.paid_less") },
    comment: t("comment"),
    commentHint: t("commentHint"),
    private: t("private"),
  };
}

function errorLabels(t: TFunction): CheckinErrorLabels {
  return { rate_limited: t("error.rate_limited"), not_found: t("error.not_found"), feature_off: t("error.feature_off"), generic: t("error.generic") };
}

/** Labels of the answer form: `send` is the private page's "Send" or the People Portal's "Send answer". */
export function salaryFormLabels(t: TFunction, monthText: string, opts: { portal?: boolean } = {}): SalaryFormLabels {
  return {
    question: salaryQuestionLabels(t, monthText),
    send: opts.portal ? t("portal.send") : t("send"),
    sending: t("sending"),
    done: { ok: t("done.ok"), problem: t("done.problem"), problemText: t("done.problemText"), needHelp: t("done.needHelp"), already: t("done.already", { month: monthText }) },
    whatsapp: t("whatsapp"),
    needHelp: t("needHelp"),
    errors: errorLabels(t),
  };
}

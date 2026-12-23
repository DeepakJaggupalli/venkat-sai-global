import "server-only";

import type { CareFormLabels } from "@/components/care/labels";
import type { CheckinErrorLabels, CheckinFormLabels, ContractPromptLabels, ContractQuestionLabels } from "@/components/checkins/labels";
import type { CareCheckinKind } from "@/db/schema/worker-checkins";
import { DEFAULT_LOCALE, isLocale, translate, type Locale } from "@/i18n/config";
import { MESSAGES } from "@/i18n/messages";
import { getLocale, type TFunction } from "@/i18n/server";
import { overrideT } from "@/modules/public-text/runtime";

/**
 * Translations for the worker's private check-in page and the People Portal contract prompt (catalogue `checkin`,
 * en/hi/te; Hindi and Telugu wording awaits native-speaker review). `?lang=` wins on the check-in page, otherwise the
 * saved language (cookie). Client forms get plain strings: functions cannot cross to the client.
 */

/** `?lang=` when it is en/hi/te, otherwise the fallback (pure). */
export function resolveCheckinLocale(requested: string | string[] | undefined, fallback: Locale): Locale {
  const value = Array.isArray(requested) ? requested[0] : requested;
  return isLocale(value) ? value : fallback;
}

export function checkinTranslator(locale: Locale): TFunction {
  const messages = MESSAGES[locale].checkin;
  const fallback = MESSAGES[DEFAULT_LOCALE].checkin;
  return (key, vars) => translate(messages, fallback, key, vars, locale);
}

export async function getCheckinT(lang?: string | string[]): Promise<{ t: TFunction; locale: Locale }> {
  const locale = resolveCheckinLocale(lang, await getLocale());
  return { t: checkinTranslator(locale), locale };
}

function contractQuestionLabels(t: TFunction): ContractQuestionLabels {
  return {
    question: t("contract.question"),
    hint: t("contract.hint"),
    yes: t("contract.yes"),
    no: t("contract.no"),
    notSure: t("contract.notSure"),
    comment: t("contract.comment"),
    commentPlaceholder: t("contract.commentPlaceholder"),
    private: t("contract.private"),
  };
}

function errorLabels(t: TFunction): CheckinErrorLabels {
  return { rate_limited: t("error.rate_limited"), not_found: t("error.not_found"), feature_off: t("error.feature_off"), generic: t("error.generic") };
}

export function checkinFormLabels(t: TFunction): CheckinFormLabels {
  return {
    questions: { reachedSafely: t("q.reachedSafely"), paidOnTime: t("q.paidOnTime"), treatedWell: t("q.treatedWell") },
    yes: t("yes"),
    no: t("no"),
    message: t("message"),
    send: t("send"),
    sending: t("sending"),
    contract: contractQuestionLabels(t),
    done: { ok: t("done.ok"), help: t("done.help"), helpText: t("done.helpText"), contract: t("done.contract"), notSaved: t("done.notSaved") },
    whatsapp: t("whatsapp"),
    errors: errorLabels(t),
  };
}

export function contractPromptLabels(t: TFunction): ContractPromptLabels {
  return {
    contract: contractQuestionLabels(t),
    send: t("portal.send"),
    sending: t("sending"),
    thanksOk: t("portal.thanksOk"),
    thanksProblem: t("portal.thanksProblem"),
    errors: errorLabels(t),
  };
}

/** Care after flying words (catalogue `worker-care`, en/hi/te) in an explicit language. */
export function careTranslator(locale: Locale): TFunction {
  const messages = MESSAGES[locale]["worker-care"];
  const fallback = MESSAGES[DEFAULT_LOCALE]["worker-care"];
  return (key, vars) => translate(messages, fallback, key, vars, locale);
}

/** careTranslator with the staff's changes from Website text (scope worker-care) on top; the code text while none. */
export async function getCareT(locale: Locale): Promise<TFunction> {
  return overrideT(careTranslator(locale), "worker-care", locale);
}

/** The care check-in form: the shared check-in words with the kind's own "reached safely" wording and the care questions. */
export function careFormLabels(t: TFunction, care: TFunction, kind: CareCheckinKind): CareFormLabels {
  const base = checkinFormLabels(t);
  return {
    ...base,
    questions: {
      reachedSafely: kind === "arrival" ? care("q.arrivedSafely") : care("q.safeAndWell"),
      accommodationOk: care("q.accommodationOk"),
      paidOnTime: base.questions.paidOnTime,
      treatedWell: base.questions.treatedWell,
    },
    done: { ...base.done, helpText: care("done.helpText") },
    privacy: care("privacy"),
    salary: { text: care("salary.text"), button: care("salary.button") },
    contactsLink: care("done.contactsLink"),
  };
}

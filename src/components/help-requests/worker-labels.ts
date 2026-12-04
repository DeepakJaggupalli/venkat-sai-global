import "server-only";

import { HELP_REQUEST_WORKER_KINDS } from "@/db/schema/help-requests";
import { DEFAULT_LOCALE, translate, type Locale } from "@/i18n/config";
import { MESSAGES } from "@/i18n/messages";
import type { TFunction } from "@/i18n/server";

import type { HelpFormLabels } from "./help-request-form";
import type { HelpNumbersLabels } from "./help-numbers";

/** Translator for the worker-help namespace in an explicit language (the /checkin page language may come from ?lang). */
export function workerHelpT(locale: Locale): TFunction {
  const messages = MESSAGES[locale]?.["worker-help"] ?? {};
  const fallback = MESSAGES[DEFAULT_LOCALE]["worker-help"] ?? {};
  return (key, vars) => translate(messages, fallback, key, vars, locale);
}

/** The pre-filled WhatsApp text in the worker's language, with the open request's code when there is one. */
export function helpWhatsappMessage(t: TFunction, code: string | null | undefined): string {
  return code ? t("whatsapp.messageCode", { code }) : t("whatsapp.message");
}

/**
 * Label props for HelpRequestForm and HelpNumbers, built on the server from the worker-help namespace. Without a number
 * on file (`phoneLast4` null, e.g. an email-only account) the phone field is required, not optional.
 */
export function workerHelpLabels(t: TFunction, opts: { phoneLast4: string | null }): { form: HelpFormLabels; numbers: HelpNumbersLabels } {
  return {
    form: {
      kindLegend: t("form.kind"),
      kinds: HELP_REQUEST_WORKER_KINDS.map((kind) => ({ value: kind, label: t(`kind.${kind}`) })),
      message: t("form.message"),
      messageHint: t("form.messageHint"),
      phone: opts.phoneLast4 ? t("form.phone") : t("form.phoneNeeded"),
      phoneRequired: !opts.phoneLast4,
      phoneKnown: opts.phoneLast4 ? t("form.phoneKnown", { last4: opts.phoneLast4 }) : null,
      phoneHint: t("form.phoneHint"),
      whatsapp: t("form.whatsapp"),
      whatsappHint: t("form.whatsappHint"),
      country: t("form.country"),
      countryChoose: t("form.countryChoose"),
      submit: t("form.submit"),
      sending: t("form.sending"),
      addMore: t("form.addMore"),
      sentTitle: t("sent.title"),
      // Placeholders are filled in the browser once the code is known.
      sentBody: t("sent.body"),
      sentMerged: t("sent.merged"),
      nextTitle: t("next.title"),
      nextSteps: [t("next.call"), t("next.listen"), t("next.again")],
      whatsappButton: t("numbers.whatsapp"),
      // "{code}" is filled in the browser once the code is known.
      whatsappMessage: t("whatsapp.messageCode"),
      opensWhatsApp: t("numbers.opensWhatsApp"),
      errors: {
        title: t("error.title"),
        phone: t("error.phone"),
        phoneRequired: t("error.phoneRequired"),
        kind: t("error.kind"),
        country: t("error.country"),
        message: t("error.message"),
        tooMany: t("error.tooMany"),
        link: t("error.link"),
        off: t("error.off"),
        generic: t("error.generic"),
      },
    },
    numbers: {
      title: t("numbers.title"),
      office: t("numbers.office"),
      whatsapp: t("numbers.whatsapp"),
      embassy: t("numbers.embassy"),
      source: t("numbers.source"),
      newTab: t("numbers.newTab"),
      opensWhatsApp: t("numbers.opensWhatsApp"),
    },
  };
}

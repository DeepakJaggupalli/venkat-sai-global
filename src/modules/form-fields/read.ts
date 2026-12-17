import "server-only";

import type { CustomFieldAnswers, CustomFieldForm } from "@/db/schema/form-custom-fields";
import { DEFAULT_LOCALE, isLocale, translate, type Locale } from "@/i18n/config";
import { MESSAGES } from "@/i18n/messages";
import { ActionError, formDataToObject, zodFieldErrors, type FieldErrors } from "@/lib/actions";
import { featureOn } from "@/modules/settings/feature-gate";

import { fieldView } from "./labels";
import { activeFields } from "./queries";
import { answerSchemaFor, CUSTOM_FIELD_SWITCHES, type CustomFieldsProps, type CustomFieldWords } from "./schemas";

/**
 * Extra questions on the public forms (server side): the localised fields for a form, and the answers read from a
 * submitted form. While the form's switch (forms.custom_fields_<form>, with its parents) is off nothing is shown or
 * read and the form works exactly as before. /send-cv and /employers/request are English pages; /call-back passes
 * its page language.
 */

export async function customFieldsOn(form: CustomFieldForm): Promise<boolean> {
  return featureOn(CUSTOM_FIELD_SWITCHES[form]);
}

/** Shared words of the questions (form-fields namespace) in the page language, English as the fallback. */
export function formFieldWords(locale: string): CustomFieldWords {
  const lang: Locale = isLocale(locale) ? locale : DEFAULT_LOCALE;
  const t = (key: string) => translate(MESSAGES[lang]["form-fields"], MESSAGES[DEFAULT_LOCALE]["form-fields"], key, undefined, lang);
  return {
    optional: t("optional"),
    choose: t("choose"),
    yes: t("yes"),
    no: t("no"),
    required: t("errors.required"),
    number: t("errors.number"),
    choice: t("errors.choice"),
    date: t("errors.date"),
    tooLong: t("errors.tooLong"),
    check: t("errors.check"),
  };
}

/** The questions of a form for its page, or null while switched off or when there are none. */
export async function customFieldsFor(form: CustomFieldForm, locale: string = DEFAULT_LOCALE): Promise<CustomFieldsProps | null> {
  if (!(await customFieldsOn(form))) return null;
  const fields = await activeFields(form);
  if (!fields.length) return null;
  return { fields: fields.map((field) => fieldView(field, locale)), words: formFieldWords(locale) };
}

/**
 * Checks the `cf_<key>` inputs of a submitted form. Answers null when the switch is off, the form has no questions or
 * nothing was answered; field errors (by input name) when an answer is missing or invalid. Unknown inputs are ignored.
 */
export async function checkCustomAnswers(form: CustomFieldForm, formData: FormData, locale: string = DEFAULT_LOCALE): Promise<{ answers: CustomFieldAnswers | null; fieldErrors: FieldErrors | null }> {
  if (!(await customFieldsOn(form))) return { answers: null, fieldErrors: null };
  const fields = await activeFields(form);
  if (!fields.length) return { answers: null, fieldErrors: null };
  const parsed = answerSchemaFor(fields, formFieldWords(locale)).safeParse(formDataToObject(formData));
  if (!parsed.success) return { answers: null, fieldErrors: zodFieldErrors(parsed.error) };
  return { answers: Object.keys(parsed.data).length ? parsed.data : null, fieldErrors: null };
}

/** checkCustomAnswers for Server Actions: null while switched off; throws ActionError with the field errors. */
export async function readCustomAnswers(form: CustomFieldForm, formData: FormData, locale: string = DEFAULT_LOCALE): Promise<{ answers: CustomFieldAnswers | null } | null> {
  if (!(await customFieldsOn(form))) return null;
  const { answers, fieldErrors } = await checkCustomAnswers(form, formData, locale);
  if (fieldErrors) throw new ActionError(formFieldWords(locale).check, { code: "invalid", fieldErrors });
  return { answers };
}

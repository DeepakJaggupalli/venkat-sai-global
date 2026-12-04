/**
 * Labels for the family-contact form and list, built from a worker-family translator (pure; server components call
 * these and pass the strings to the client form as props).
 */
import { FAMILY_CHANNEL_VALUES, FAMILY_LANGUAGE_VALUES, FAMILY_RELATION_VALUES, type Translate } from "@/modules/family-contacts/rules";

import type { FamilyContactFormLabels, FamilyContactFormOptions } from "./family-contact-form";
import type { RemoveFamilyContactLabels } from "./remove-family-contact-button";

export function familyFormLabels(t: Translate): FamilyContactFormLabels {
  return {
    title: t("form.title"),
    required: t("form.required"),
    name: t("form.name"),
    relation: t("form.relation"),
    choose: t("form.choose"),
    phone: t("form.phone"),
    phoneHint: t("form.phoneHint"),
    channel: t("form.channel"),
    channelHint: t("form.channelHint"),
    language: t("form.language"),
    consentTitle: t("form.consentTitle"),
    consent: t("form.consent"),
    consentCheck: t("form.consentCheck"),
    submit: t("form.submit"),
    saving: t("form.saving"),
    errorTitle: t("errors.fix"),
  };
}

export function familyFormOptions(t: Translate): FamilyContactFormOptions {
  return {
    relations: FAMILY_RELATION_VALUES.map((value) => ({ value, label: t(`relation.${value}`) })),
    channels: FAMILY_CHANNEL_VALUES.map((value) => ({ value, label: t(`channel.${value}`) })),
    languages: FAMILY_LANGUAGE_VALUES.map((value) => ({ value, label: t(`language.${value}`) })),
  };
}

export function removeFamilyContactLabels(t: Translate, name: string): RemoveFamilyContactLabels {
  return { remove: t("list.remove"), title: t("list.removeTitle", { name }), text: t("list.removeText"), cancel: t("list.cancel"), pending: t("list.removing") };
}

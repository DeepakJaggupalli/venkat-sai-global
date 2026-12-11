import "server-only";

import type { MyStoryLabels, StoryCardLabels, StoryErrorLabels, StoryFormLabels } from "@/components/worker-stories/labels";
import { STORY_ERROR_CODES } from "@/components/worker-stories/labels";
import { DEFAULT_LOCALE, translate, type Locale } from "@/i18n/config";
import { MESSAGES } from "@/i18n/messages";
import { getLocale, type TFunction } from "@/i18n/server";
import { resolveCheckinLocale } from "@/modules/checkins/i18n";

import { STORY_LOCALES, STORY_MAX, STORY_MIN, STORY_PART_MAX } from "./rules";

/**
 * Translations for the worker story pages (/stories, /talent/story, /checkin/<code>/story), the home and check-in
 * cards and the WhatsApp texts staff send (catalogue `worker-story`, en/hi/te, server-side only; Hindi and Telugu
 * wording awaits native-speaker review). `?lang=` wins, otherwise the saved language. The stories themselves are
 * never translated: they show as written, with "Written in …" when the page is in another language.
 */

export function storyTranslator(locale: Locale): TFunction {
  const messages = MESSAGES[locale]["worker-story"];
  const fallback = MESSAGES[DEFAULT_LOCALE]["worker-story"];
  return (key, vars) => translate(messages, fallback, key, vars, locale);
}

/** The saved language, or `?lang=` when given. */
export async function getStoryT(lang?: string | string[]): Promise<{ t: TFunction; locale: Locale }> {
  const locale = resolveCheckinLocale(lang, await getLocale());
  return { t: storyTranslator(locale), locale };
}

const ERROR_VARS: Partial<Record<string, Record<string, number>>> = {
  story_short: { min: STORY_MIN },
  story_long: { max: STORY_MAX },
  part_long: { max: STORY_PART_MAX },
};

export function storyErrorLabels(t: TFunction): StoryErrorLabels {
  const entries = STORY_ERROR_CODES.map((code) => [code, t(`error.${code}`, ERROR_VARS[code])]);
  return { ...Object.fromEntries(entries), generic: t("error.generic") } as StoryErrorLabels;
}

export function storyLanguageNames(t: TFunction): Record<Locale, string> {
  return Object.fromEntries(STORY_LOCALES.map((l) => [l, t(`lang.${l}`)])) as Record<Locale, string>;
}

/** The story form; `names` are the two previews made from the CV name. */
export function storyFormLabels(t: TFunction, names: { firstName: string; initials: string }): StoryFormLabels {
  return {
    title: t("form.title"),
    intro: t("form.intro"),
    story: t("form.story"),
    storyHint: t("form.storyHint", { min: STORY_MIN }),
    helped: t("form.helped"),
    helpedHint: t("form.helpedHint"),
    advice: t("form.advice"),
    adviceHint: t("form.adviceHint"),
    trade: t("form.trade"),
    country: t("form.country"),
    countryNone: t("form.countryNone"),
    locale: t("form.locale"),
    localeNames: storyLanguageNames(t),
    photo: t("form.photo"),
    photoHint: t("form.photoHint"),
    photoChoose: t("form.photoChoose"),
    photoRemove: t("form.photoRemove"),
    photoPreviewAlt: t("form.photoPreviewAlt"),
    showPhoto: t("form.showPhoto"),
    showPhotoHint: t("form.showPhotoHint"),
    nameStyle: t("form.nameStyle"),
    nameFirst: t("form.nameFirst", { name: names.firstName }),
    nameInitials: t("form.nameInitials", { initials: names.initials }),
    consent: t("form.consent"),
    consentNote: t("form.consentNote"),
    noFees: t("form.noFees"),
    optional: t("form.optional"),
    submit: t("form.submit"),
    sending: t("form.sending"),
    counter: t("form.counter"),
    errorsTitle: t("form.errorsTitle"),
    success: { title: t("form.success.title"), text: t("form.success.text") },
    errors: storyErrorLabels(t),
  };
}

export function myStoryLabels(t: TFunction, opts: { sentOn: string; names: { firstName: string; initials: string } }): MyStoryLabels {
  return {
    statusTitle: t("status.title"),
    errorsTitle: t("form.errorsTitle"),
    sentOn: t("status.sentOn", { date: opts.sentOn }),
    view: t("mine.view"),
    yourWords: t("mine.yourWords"),
    parts: { story: t("public.partStory"), helped: t("public.partHelped"), advice: t("public.partAdvice") },
    choices: {
      title: t("mine.choices"),
      nameStyle: t("form.nameStyle"),
      nameFirst: t("form.nameFirst", { name: opts.names.firstName }),
      nameInitials: t("form.nameInitials", { initials: opts.names.initials }),
      showPhoto: t("form.showPhoto"),
      noPhoto: t("mine.noPhoto"),
      save: t("mine.saveChoices"),
      saving: t("mine.saving"),
      saved: t("mine.saved"),
    },
    confirm: {
      title: t("mine.confirm.title"),
      intro: t("mine.confirm.intro"),
      before: t("mine.confirm.before"),
      after: t("mine.confirm.after"),
      agree: t("mine.confirm.agree"),
      keep: t("mine.confirm.keep"),
      agreed: t("mine.confirm.agreed"),
      kept: t("mine.confirm.kept"),
    },
    withdraw: {
      button: t("mine.withdraw.button"),
      title: t("mine.withdraw.title"),
      body: t("mine.withdraw.body"),
      confirm: t("mine.withdraw.confirm"),
      cancel: t("mine.withdraw.cancel"),
      pending: t("mine.withdraw.pending"),
      done: t("mine.withdraw.done"),
    },
    errors: storyErrorLabels(t),
  };
}

/** Labels of a public story card (English on the English trade and country pages). */
export function storyCardLabels(t: TFunction): StoryCardLabels {
  return {
    partStory: t("public.partStory"),
    partHelped: t("public.partHelped"),
    partAdvice: t("public.partAdvice"),
    sharedOn: t("public.sharedOn"),
    ownWords: t("public.ownWords"),
    typoNote: t("public.typoNote"),
    confirmedNote: t("public.confirmedNote"),
    writtenIn: t("public.writtenIn"),
    photoAlt: t("public.photoAlt"),
    languages: storyLanguageNames(t),
  };
}

/** WhatsApp text staff send to ask for a story or to ask the worker to check a suggested change, in the worker's language. */
export function storyWhatsappMessage(kind: "ask" | "confirm", locale: Locale, firstName: string, url: string): string {
  const t = storyTranslator(locale);
  return t(kind === "ask" ? "ask.message" : "confirm.message", { name: firstName || "", url }).replace(/\s+,/u, ",");
}

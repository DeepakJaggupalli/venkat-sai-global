/**
 * Pick a notice's wording for a reader (pure, client-safe). Hindi and Telugu are typed by staff on the announcement;
 * each field falls back to the English text on its own (a Hindi title with no Hindi message shows the English message).
 * Every other language (English, Odia, Arabic) reads English.
 */
import { NOTICE_TRANSLATION_LOCALES, type NoticeTranslationLocale, type NoticeTranslations } from "@/db/schema/content";

type Wording = { title: string; body: string | null; linkLabel: string | null; translations: NoticeTranslations };

/** The text of one field and the language it is in (for `lang` attributes). */
export type NoticeText = { text: string; lang: "en" | NoticeTranslationLocale };

/** hi / te when the reader's language has staff-typed wording, otherwise null (English). */
export function noticeLocale(locale: string | null | undefined): NoticeTranslationLocale | null {
  return (NOTICE_TRANSLATION_LOCALES as readonly string[]).includes(locale ?? "") ? (locale as NoticeTranslationLocale) : null;
}

/** Each field of a notice in the reader's language where staff typed it, else English (null = no such field). */
export function noticeWording(a: Wording, locale: string | null | undefined): { title: NoticeText; body: NoticeText | null; linkLabel: NoticeText | null } {
  const target = noticeLocale(locale);
  const typed = target ? a.translations[target] : undefined;
  const pick = (own: string | undefined, english: string | null): NoticeText | null => {
    if (target && own?.trim()) return { text: own.trim(), lang: target };
    return english ? { text: english, lang: "en" } : null;
  };
  return {
    title: pick(typed?.title, a.title) ?? { text: a.title, lang: "en" },
    body: pick(typed?.body, a.body),
    linkLabel: pick(typed?.linkLabel, a.linkLabel),
  };
}

/** The same notice with its title, message and link text in the reader's language (unchanged for English). */
export function localizeNotice<T extends Wording>(a: T, locale: string | null | undefined): T {
  if (!noticeLocale(locale)) return a;
  const w = noticeWording(a, locale);
  return { ...a, title: w.title.text, body: w.body?.text ?? null, linkLabel: w.linkLabel?.text ?? null };
}

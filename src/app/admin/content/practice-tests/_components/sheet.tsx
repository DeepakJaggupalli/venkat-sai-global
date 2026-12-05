import { LinkTabs } from "@/components/shared/link-tabs";
import { StatusBadge } from "@/components/shared/status-badge";
import type { Tone } from "@/components/shared/tones";
import { PUBLIC_LOCALE_LABELS } from "@/i18n/config";
import { formatDate } from "@/lib/format";
import { TRANSLATED_PRACTICE_LOCALES, type TranslatedPracticeLocale } from "@/modules/practice-tests/locales";
import type { PracticeTranslationStatus } from "@/modules/practice-tests/localise";

/**
 * Shared pieces of the practice test translation pages in the Command Centre (English-only staff UI): the state
 * badge, the Hindi / Telugu tabs and the print rules that put only the sheet on paper.
 */

export const PRACTICE_TRANSLATIONS_ADMIN_PATH = "/admin/content/practice-tests";

/** Only the sheet is printed (the Command Centre shell and the controls are hidden on paper). */
export const SHEET_ID = "practice-review-sheet";
export const SHEET_PRINT_CSS = `@media print {
  @page { size: A4; margin: 12mm; }
  body * { visibility: hidden !important; }
  #${SHEET_ID}, #${SHEET_ID} * { visibility: visible !important; }
  #${SHEET_ID} { position: absolute; left: 0; top: 0; width: 100%; padding: 0 !important; border: 0 !important; box-shadow: none !important; }
  #${SHEET_ID} tr { break-inside: avoid; }
}`;

export const SHEET_CELL = "border border-[#9ca3af] px-2 py-1.5 align-top";

/**
 * "Telugu (తెలుగు)" for the sheet headings the reviewer reads, with the native name marked up in its own language so a
 * screen reader switches voice. Plain-text places (titles, breadcrumbs, captions) use the English name only.
 */
export function LanguageName({ locale }: { locale: TranslatedPracticeLocale }) {
  const { english, label } = PUBLIC_LOCALE_LABELS[locale];
  return (
    <>
      {english} (<span lang={locale}>{label}</span>)
    </>
  );
}

/** A review date (YYYY-MM-DD) as "4 Dec 2026"; UTC so a date-only value never shifts a day. */
export function reviewDate(checkedOn: string): string {
  return formatDate(checkedOn, { timeZone: "UTC" });
}

const STATE_BADGE: Record<PracticeTranslationStatus["state"], { tone: Tone; label: string }> = {
  published: { tone: "success", label: "Live" },
  draft: { tone: "warning", label: "Not checked" },
  stale: { tone: "danger", label: "Changed since check (not live)" },
  missing: { tone: "neutral", label: "Not translated" },
};

export function TranslationStateBadge({ status }: { status: PracticeTranslationStatus }) {
  const { tone, label } = STATE_BADGE[status.state];
  const checkedOn = status.state === "published" ? status.translation.review?.checkedOn : undefined;
  return <StatusBadge tone={tone}>{checkedOn ? `${label} (checked ${reviewDate(checkedOn)})` : label}</StatusBadge>;
}

/** Hindi / Telugu tabs for a sheet page (`?lang=`). */
export function LanguageTabs({ path, locale }: { path: string; locale: TranslatedPracticeLocale }) {
  const items = TRANSLATED_PRACTICE_LOCALES.map((l) => ({ href: `${path}?lang=${l}`, label: PUBLIC_LOCALE_LABELS[l].english }));
  return <LinkTabs label="Translation language" items={items} activeHref={`${path}?lang=${locale}`} className="print:hidden" />;
}

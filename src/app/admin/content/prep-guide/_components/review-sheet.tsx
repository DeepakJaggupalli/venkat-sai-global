import { StatusBadge } from "@/components/shared/status-badge";
import type { Tone } from "@/components/shared/tones";
import { CONTACT } from "@/config/contact";
import { PUBLIC_LOCALE_LABELS } from "@/i18n/config";
import { formatExportDateTime } from "@/lib/xlsx-export";
import type { TranslatedPracticeLocale } from "@/modules/practice-tests/locales";
import type { PrepTranslationStatus } from "@/modules/prep-guide/localise";
import type { PrepSheetRow } from "@/modules/prep-guide/sheet";

import { LanguageName, reviewDate, SHEET_CELL, SHEET_ID } from "@/app/admin/content/practice-tests/_components/sheet";

/** The admin page of the guide's translations (English-only staff UI). */
export const PREP_TRANSLATIONS_ADMIN_PATH = "/admin/content/prep-guide";

const STATE_BADGE: Record<PrepTranslationStatus["state"], { tone: Tone; label: string }> = {
  published: { tone: "success", label: "Live" },
  draft: { tone: "warning", label: "Not checked" },
  stale: { tone: "danger", label: "Changed since check (not live)" },
  missing: { tone: "neutral", label: "Not translated" },
};

/** The state of a language in words, with the check date while live (as for the practice tests). */
export function PrepStateBadge({ status }: { status: PrepTranslationStatus }) {
  const { tone, label } = STATE_BADGE[status.state];
  const checkedOn = status.state === "published" ? status.translation.review?.checkedOn : undefined;
  return <StatusBadge tone={tone}>{checkedOn ? `${label} (checked ${reviewDate(checkedOn)})` : label}</StatusBadge>;
}

/**
 * The side-by-side review sheet of the whole guide in one language. A native speaker reads it on screen or on paper,
 * starting with what workers never pay for and the safety basics, returns corrections, then signs the final sheet
 * with its review code. Only this sheet prints (SHEET_PRINT_CSS on the page).
 */
export function PrepReviewSheet({ locale, status, rows }: { locale: TranslatedPracticeLocale; status: PrepTranslationStatus; rows: readonly PrepSheetRow[] }) {
  const language = PUBLIC_LOCALE_LABELS[locale].english;
  const translated = rows.filter((r) => r.translated !== null).length;
  return (
    <article id={SHEET_ID} className="overflow-x-auto rounded-xl border border-border bg-white p-4 text-[13px] text-black sm:p-8" aria-labelledby="prep-sheet-title" data-testid="prep-review-sheet">
      <header className="border-b-2 border-black pb-3">
        <p className="text-lg font-bold">{CONTACT.businessName}</p>
        <p className="text-xs">Interview and trade test guide: translation review sheet</p>
      </header>
      <h2 id="prep-sheet-title" className="mt-4 text-xl font-bold">
        Interview and trade test guide: <LanguageName locale={locale} />
      </h2>
      <dl className="mt-3 grid gap-x-6 gap-y-1 sm:grid-cols-3">
        <div className="flex gap-2">
          <dt className="font-semibold">Review code:</dt>
          <dd className="font-mono" data-testid="review-code">
            {status.code ?? "No translation yet"}
          </dd>
        </div>
        <div className="flex gap-2">
          <dt className="font-semibold">Lines:</dt>
          <dd className="tabular-nums">
            {translated} of {rows.length} translated
          </dd>
        </div>
        <div className="flex items-center gap-2">
          <dt className="font-semibold">State:</dt>
          <dd>
            <PrepStateBadge status={status} />
          </dd>
        </div>
      </dl>
      <p className="mt-3">
        Check that each line means the same as the English, in plain words that workers use on site. Check &quot;What you never pay for&quot; and the safety basics first. Terms
        under &quot;Keep in English letters&quot; must stay exactly as written.
      </p>

      <table className="mt-4 w-full min-w-[720px] border-collapse">
        <caption className="sr-only">Every line of the guide in English and {language}, with the terms to keep in English letters</caption>
        <thead>
          <tr className="bg-[#f3f4f6]">
            <th scope="col" className={`${SHEET_CELL} w-40 text-left`}>
              Part
            </th>
            <th scope="col" className={`${SHEET_CELL} text-left`}>
              English
            </th>
            <th scope="col" className={`${SHEET_CELL} text-left`}>
              <LanguageName locale={locale} />
            </th>
            <th scope="col" className={`${SHEET_CELL} w-32 text-left`}>
              Keep in English letters
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} data-testid="prep-sheet-row" data-key={r.key}>
              <th scope="row" className={`${SHEET_CELL} text-left font-semibold`}>
                {r.part}
              </th>
              <td lang="en" className={SHEET_CELL}>
                {r.english}
              </td>
              {r.translated === null ? (
                <td className={`${SHEET_CELL} font-semibold`}>Not translated</td>
              ) : (
                <td lang={locale} className={SHEET_CELL}>
                  {r.translated}
                </td>
              )}
              <td className={SHEET_CELL}>{r.keepLatin.join(", ")}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="mt-8 grid gap-6 sm:grid-cols-3">
        <p>Checked by (role): ______________________</p>
        <p>Date: ______________________</p>
        <p>Signature: ______________________</p>
      </div>
      {status.code ? (
        <p className="mt-3">
          I have checked this translation against the English, and the review code on this sheet is <span className="font-mono font-semibold">{status.code}</span>.
        </p>
      ) : null}
      <p className="mt-6 text-[11px] text-[#4b5563]">Printed {formatExportDateTime(new Date())} (India time). Keep the signed sheet in the office file. Any later change to the text needs a new check.</p>
    </article>
  );
}

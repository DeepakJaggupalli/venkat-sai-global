import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";

import { PrintButton } from "@/components/public/seo-landing/print-button";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { CONTACT } from "@/config/contact";
import { PUBLIC_LOCALE_LABELS } from "@/i18n/config";
import { MESSAGES } from "@/i18n/messages";
import { sp, type SearchParams } from "@/lib/http";
import { formatExportDateTime } from "@/lib/xlsx-export";
import { CONTENT_ADMIN_PATHS } from "@/modules/content/links";
import { requireStaff } from "@/modules/identity/authz";
import { TRANSLATED_PRACTICE_LOCALES } from "@/modules/practice-tests/locales";
import { requireFeature } from "@/modules/settings/feature-gate";

import { LanguageName, LanguageTabs, PRACTICE_TRANSLATIONS_ADMIN_PATH, SHEET_CELL, SHEET_ID, SHEET_PRINT_CSS } from "../_components/sheet";

export const metadata: Metadata = { title: "Practice test page text" };

const langSchema = z.enum(TRANSLATED_PRACTICE_LOCALES).default("te");

/** The honesty-critical "practice only, no certificate" note is checked first. */
const FIRST_KEYS = ["note.title", "note.body"];

/**
 * /admin/content/practice-tests/page-text?lang=hi|te: the headings, buttons and notes of the practice test pages
 * (catalogue `practice-tests`), English next to the translation, with text that is still the English flagged.
 */
export default async function PracticePageTextPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireStaff("content.view");
  await requireFeature("site.practice_tests");
  const lang = langSchema.safeParse(sp(await searchParams, "lang"));
  if (!lang.success) notFound();
  const locale = lang.data;
  const language = PUBLIC_LOCALE_LABELS[locale].english;
  const english = MESSAGES.en["practice-tests"];
  const translated = MESSAGES[locale]["practice-tests"];
  const keys = [...FIRST_KEYS, ...Object.keys(english).filter((k) => !FIRST_KEYS.includes(k))];
  const untranslated = keys.filter((k) => !translated[k] || translated[k] === english[k]).length;
  const path = `${PRACTICE_TRANSLATIONS_ADMIN_PATH}/page-text`;

  return (
    <div className="space-y-6">
      <style>{SHEET_PRINT_CSS}</style>
      <PageHeader
        className="print:hidden"
        title={`Practice test page text: ${language}`}
        description="The words around the questions on the practice test pages. Words in {curly brackets} are filled in by the website and must stay exactly as they are."
        breadcrumbs={[
          { label: "Command Centre", href: "/admin" },
          { label: "Content", href: CONTENT_ADMIN_PATHS.content },
          { label: "Practice test translations", href: PRACTICE_TRANSLATIONS_ADMIN_PATH },
          { label: `Page text (${language})` },
        ]}
        actions={<PrintButton />}
      />
      <LanguageTabs path={path} locale={locale} />

      <article id={SHEET_ID} className="overflow-x-auto rounded-xl border border-border bg-white p-4 text-[13px] text-black sm:p-8" aria-labelledby="sheet-title">
        <header className="border-b-2 border-black pb-3">
          <p className="text-lg font-bold">{CONTACT.businessName}</p>
          <p className="text-xs">Free practice tests: page text review sheet</p>
        </header>
        <h2 id="sheet-title" className="mt-4 text-xl font-bold">
          Page text: <LanguageName locale={locale} />
        </h2>
        <p className="mt-2" data-testid="page-text-untranslated">
          {untranslated ? `${untranslated} of ${keys.length} texts are still in English.` : `All ${keys.length} texts are translated.`}
        </p>
        <table className="mt-4 w-full min-w-[640px] border-collapse">
          <caption className="sr-only">Page text in English and {language}</caption>
          <thead>
            <tr className="bg-[#f3f4f6]">
              <th scope="col" className={`${SHEET_CELL} w-40 text-left`}>
                Key
              </th>
              <th scope="col" className={`${SHEET_CELL} text-left`}>
                English
              </th>
              <th scope="col" className={`${SHEET_CELL} text-left`}>
                <LanguageName locale={locale} />
              </th>
            </tr>
          </thead>
          <tbody>
            {keys.map((key) => {
              const value = translated[key];
              const same = !value || value === english[key];
              return (
                <tr key={key} data-testid="page-text-row" data-key={key}>
                  <th scope="row" className={`${SHEET_CELL} text-left font-mono text-xs font-normal break-all`}>
                    {key}
                  </th>
                  <td lang="en" className={`${SHEET_CELL} whitespace-pre-line`}>
                    {english[key]}
                  </td>
                  <td lang={same ? "en" : locale} className={`${SHEET_CELL} whitespace-pre-line`}>
                    {same ? <StatusBadge tone="warning">Still in English</StatusBadge> : null} {value ?? english[key]}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="mt-8 grid gap-6 sm:grid-cols-3">
          <p>Checked by (role): ______________________</p>
          <p>Signature: ______________________</p>
          <p>Date: ______________________</p>
        </div>
        <p className="mt-6 text-[11px] text-[#4b5563]">Printed {formatExportDateTime(new Date())} (India time).</p>
      </article>
    </div>
  );
}

import { CheckCircle2 } from "lucide-react";

import { CONTACT } from "@/config/contact";
import { PUBLIC_LOCALE_LABELS } from "@/i18n/config";
import { formatExportDateTime } from "@/lib/xlsx-export";
import { latinTermsIn, numberTokensIn } from "@/modules/practice-tests/glossary";
import type { TranslatedPracticeLocale } from "@/modules/practice-tests/locales";
import type { PracticeQuestion, PracticeQuestionTranslation, PracticeTest, PracticeTestTranslation } from "@/modules/practice-tests/types";

import { LanguageName, SHEET_CELL, SHEET_ID } from "./sheet";

const LETTERS = ["A", "B", "C", "D"] as const;

/** Question, options A to D (the right one marked with an icon and words) and explanation, in one language. */
function QuestionCell({ number, question, correctIndex, lang }: { number: number; question: PracticeQuestion | PracticeQuestionTranslation; correctIndex: number; lang: string }) {
  return (
    <td lang={lang} className={SHEET_CELL}>
      <p className="font-semibold">
        {number}. {question.question}
      </p>
      <ol className="mt-2 space-y-1">
        {question.options.map((option, i) => (
          <li key={LETTERS[i]} className="flex gap-1.5">
            <span className="font-semibold">{LETTERS[i]}.</span>
            <span>
              {option}
              {i === correctIndex ? (
                <span lang="en" className="ml-1.5 inline-flex items-center gap-1 font-semibold whitespace-nowrap">
                  <CheckCircle2 aria-hidden="true" className="size-3.5" />
                  Right answer
                </span>
              ) : null}
            </span>
          </li>
        ))}
      </ol>
      <p className="mt-2">{question.explanation}</p>
    </td>
  );
}

/** Every term and number the translation must keep exactly as in English, for this question. */
function keptInEnglish(q: PracticeQuestion): string[] {
  const text = [q.question, ...q.options, q.explanation].join("\n");
  return [...new Set([...latinTermsIn(text), ...numberTokensIn(text)])];
}

const DETAILS = [
  ["name", "Name"],
  ["title", "Page heading"],
  ["summary", "Summary"],
  ["suits", "Suits"],
  ["metaTitle", "Search title"],
  ["metaDescription", "Search description"],
] as const satisfies readonly (readonly [keyof PracticeTestTranslation & keyof PracticeTest, string])[];

/**
 * The side-by-side review sheet for one test and language. A native speaker who knows the trade reads it on screen
 * or on paper, returns corrections, then signs the final sheet with its review code. The right answer comes from the
 * English test and is marked in both columns.
 */
export function ReviewSheet({ test, translation, locale, code }: { test: PracticeTest; translation: PracticeTestTranslation; locale: TranslatedPracticeLocale; code: string }) {
  const language = PUBLIC_LOCALE_LABELS[locale].english;
  return (
    <article id={SHEET_ID} className="overflow-x-auto rounded-xl border border-border bg-white p-4 text-[13px] text-black sm:p-8" aria-labelledby="sheet-title">
      <header className="border-b-2 border-black pb-3">
        <p className="text-lg font-bold">{CONTACT.businessName}</p>
        <p className="text-xs">Free practice tests: translation review sheet</p>
      </header>
      <h2 id="sheet-title" className="mt-4 text-xl font-bold">
        {test.title}: <LanguageName locale={locale} />
      </h2>
      <dl className="mt-3 grid gap-x-6 gap-y-1 sm:grid-cols-2">
        <div className="flex gap-2">
          <dt className="font-semibold">Review code:</dt>
          <dd className="font-mono">{code}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="font-semibold">Questions:</dt>
          <dd className="tabular-nums">
            {Object.keys(translation.questions).length} of {test.questions.length} translated
          </dd>
        </div>
      </dl>
      <p className="mt-3">
        Check that each question means the same as the English, that exactly one option is right and it is the one marked, that the words are the ones used on site, and
        that the explanation is accurate. Terms and numbers under &quot;Kept in English letters&quot; must stay exactly as written.
      </p>

      <h3 className="mt-6 text-base font-bold">Test details</h3>
      <table className="mt-2 w-full min-w-[640px] border-collapse">
        <caption className="sr-only">Test details in English and {language}</caption>
        <thead>
          <tr className="bg-[#f3f4f6]">
            <th scope="col" className={`${SHEET_CELL} w-36 text-left`}>
              Field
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
          {DETAILS.map(([key, label]) => (
            <tr key={key}>
              <th scope="row" className={`${SHEET_CELL} text-left font-semibold`}>
                {label}
              </th>
              <td lang="en" className={SHEET_CELL}>
                {test[key]}
              </td>
              <td lang={locale} className={SHEET_CELL}>
                {translation[key]}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3 className="mt-6 text-base font-bold">Questions</h3>
      <table className="mt-2 w-full min-w-[640px] border-collapse">
        <caption className="sr-only">Each question in English and {language}, with the right answer marked</caption>
        <thead>
          <tr className="bg-[#f3f4f6]">
            <th scope="col" className={`${SHEET_CELL} w-1/2 text-left`}>
              English
            </th>
            <th scope="col" className={`${SHEET_CELL} w-1/2 text-left`}>
              <LanguageName locale={locale} />
            </th>
          </tr>
        </thead>
        <tbody>
          {test.questions.map((q, n) => {
            const tr = translation.questions[q.id];
            const kept = keptInEnglish(q);
            return [
              <tr key={q.id} data-testid="review-sheet-question" data-question={q.id}>
                <QuestionCell number={n + 1} question={q} correctIndex={q.correctIndex} lang="en" />
                {tr ? (
                  <QuestionCell number={n + 1} question={tr} correctIndex={q.correctIndex} lang={locale} />
                ) : (
                  <td className={`${SHEET_CELL} font-semibold`}>Not translated yet</td>
                )}
              </tr>,
              kept.length ? (
                <tr key={`${q.id}-kept`}>
                  <td colSpan={2} className={`${SHEET_CELL} bg-[#f9fafb]`}>
                    <span className="font-semibold">Kept in English letters:</span> {kept.join(", ")}
                  </td>
                </tr>
              ) : null,
            ];
          })}
        </tbody>
      </table>

      <div className="mt-8 grid gap-6 sm:grid-cols-3">
        <p>Checked by (role): ______________________</p>
        <p>Signature: ______________________</p>
        <p>Date: ______________________</p>
      </div>
      <p className="mt-3">
        I have checked this translation against the English, and the review code on this sheet is <span className="font-mono font-semibold">{code}</span>.
      </p>
      <p className="mt-6 text-[11px] text-[#4b5563]">Printed {formatExportDateTime(new Date())} (India time). Keep the signed sheet in the office file. Any later change to the text needs a new check.</p>
    </article>
  );
}

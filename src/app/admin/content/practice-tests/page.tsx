import type { Metadata } from "next";
import Link from "next/link";

import { FeatureOffNotice } from "@/components/admin/feature-off-notice";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { PUBLIC_LOCALE_LABELS } from "@/i18n/config";
import { CONTENT_ADMIN_PATHS } from "@/modules/content/links";
import { requireStaff } from "@/modules/identity/authz";
import { PRACTICE_TESTS } from "@/modules/practice-tests/content";
import { TRANSLATED_PRACTICE_LOCALES } from "@/modules/practice-tests/locales";
import { practiceTranslationStatus } from "@/modules/practice-tests/localise";
import { requireFeature } from "@/modules/settings/feature-gate";

import { PRACTICE_TRANSLATIONS_ADMIN_PATH, TranslationStateBadge } from "./_components/sheet";

export const metadata: Metadata = { title: "Practice test translations" };

const HOW_TO_CHECK = [
  "Open a test's sheet below and print it, or read it on screen.",
  "A native speaker who knows the trade checks each question: it means the same as the English, exactly one option is right and it is the marked one, the words are the ones used on site, and the explanation is accurate.",
  "They return their corrections. Once those are made, they sign the final sheet, which shows its review code.",
  "Send the developer the review code, the date and the reviewer's role (never a name). The developer records them, and the translation goes live only while the text still matches that code. Keep the signed sheet in the office file: it is not sent or uploaded.",
] as const;

/**
 * /admin/content/practice-tests: which Hindi and Telugu practice test translations are live, with a printable review
 * sheet for each test and language, and the translated page text. Read-only: translations are recorded in code
 * (src/modules/practice-tests/translations) once a native speaker has checked them.
 */
export default async function PracticeTranslationsPage() {
  await requireStaff("content.view");
  await requireFeature("site.practice_tests");
  return (
    <div className="space-y-6">
      <FeatureOffNotice feature="site.practice_tests_languages" />
      <PageHeader
        title="Practice test translations"
        description="Hindi and Telugu versions of the free practice tests. A translation is shown on the website only after a native speaker who knows the trade has checked it, and only while its text is unchanged since that check. Until then visitors see the English test."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Content", href: CONTENT_ADMIN_PATHS.content }, { label: "Practice test translations" }]}
      />

      <SectionCard title="Tests" description="Open a sheet to review a translation side by side with the English, and print it for the reviewer." flush>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] text-sm">
            <caption className="sr-only">Translation status of each practice test, per language</caption>
            <thead className="bg-surface-subtle text-left text-xs text-muted-foreground">
              <tr>
                <th scope="col" className="p-3 font-medium">
                  Test
                </th>
                {TRANSLATED_PRACTICE_LOCALES.map((locale) => (
                  <th key={locale} scope="col" className="p-3 font-medium">
                    {PUBLIC_LOCALE_LABELS[locale].english}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {PRACTICE_TESTS.map((test) => (
                <tr key={test.slug} className="align-top" data-testid="translation-row">
                  <th scope="row" className="p-3 text-left font-medium text-foreground">
                    {test.title}
                  </th>
                  {TRANSLATED_PRACTICE_LOCALES.map((locale) => {
                    const status = practiceTranslationStatus(test, locale);
                    return (
                      <td key={locale} className="p-3" data-testid="translation-status" data-slug={test.slug} data-locale={locale} data-state={status.state}>
                        <div className="flex flex-col items-start gap-1.5">
                          <TranslationStateBadge status={status} />
                          <Link href={`${PRACTICE_TRANSLATIONS_ADMIN_PATH}/${test.slug}?lang=${locale}`} className="font-medium text-teal-strong underline-offset-4 hover:underline">
                            {status.state === "missing" ? "Details" : "Review sheet"}
                            <span className="sr-only">
                              {" "}
                              for {test.title} in {PUBLIC_LOCALE_LABELS[locale].english}
                            </span>
                          </Link>
                        </div>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>

      <SectionCard title="Page text" description="The headings, buttons and notes around the questions. Check them the same way.">
        <ul className="flex flex-wrap gap-x-6 gap-y-2">
          {TRANSLATED_PRACTICE_LOCALES.map((locale) => (
            <li key={locale}>
              <Link href={`${PRACTICE_TRANSLATIONS_ADMIN_PATH}/page-text?lang=${locale}`} className="font-medium text-teal-strong underline-offset-4 hover:underline" data-testid="page-text-link">
                Page text in {PUBLIC_LOCALE_LABELS[locale].english}
              </Link>
            </li>
          ))}
        </ul>
      </SectionCard>

      <SectionCard title="How to check a translation">
        <ol className="list-decimal space-y-2 pl-5 text-sm">
          {HOW_TO_CHECK.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </SectionCard>
    </div>
  );
}

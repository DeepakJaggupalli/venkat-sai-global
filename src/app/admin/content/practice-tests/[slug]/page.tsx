import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { z } from "zod";

import { FeatureOffNotice } from "@/components/admin/feature-off-notice";
import { PrintButton } from "@/components/public/seo-landing/print-button";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { PUBLIC_LOCALE_LABELS } from "@/i18n/config";
import { sp, type SearchParams } from "@/lib/http";
import { CONTENT_ADMIN_PATHS } from "@/modules/content/links";
import { requireStaff } from "@/modules/identity/authz";
import { practiceTestBySlug, practiceTestPath } from "@/modules/practice-tests/content";
import { TRANSLATED_PRACTICE_LOCALES } from "@/modules/practice-tests/locales";
import { practiceTranslationStatus } from "@/modules/practice-tests/localise";
import { featureOff, requireFeature } from "@/modules/settings/feature-gate";

import { ReviewSheet } from "../_components/review-sheet";
import { LanguageTabs, PRACTICE_TRANSLATIONS_ADMIN_PATH, reviewDate, SHEET_PRINT_CSS, TranslationStateBadge } from "../_components/sheet";

export const metadata: Metadata = { title: "Practice test review sheet" };

const langSchema = z.enum(TRANSLATED_PRACTICE_LOCALES).default("te");

type Props = { params: Promise<{ slug: string }>; searchParams: Promise<SearchParams> };

/**
 * /admin/content/practice-tests/[slug]?lang=hi|te: the printable side-by-side review sheet of one test and language,
 * with the review code the reviewer signs. An unknown test or language is "page not found".
 */
export default async function PracticeTranslationSheetPage({ params, searchParams }: Props) {
  await requireStaff("content.view");
  await requireFeature("site.practice_tests");
  const { slug } = await params;
  const test = practiceTestBySlug(slug);
  const lang = langSchema.safeParse(sp(await searchParams, "lang"));
  if (!test || !lang.success) notFound();
  const locale = lang.data;
  const status = practiceTranslationStatus(test, locale);
  const language = PUBLIC_LOCALE_LABELS[locale].english;
  const path = `${PRACTICE_TRANSLATIONS_ADMIN_PATH}/${test.slug}`;
  const review = status.translation?.review ?? null;
  // The public page shows this translation only while both switches are on, so the link is hidden otherwise.
  const viewable = status.state === "published" && !(await featureOff("site.practice_tests_languages"));

  return (
    <div className="space-y-6">
      <style>{SHEET_PRINT_CSS}</style>
      <div className="print:hidden">
        <FeatureOffNotice feature="site.practice_tests_languages" />
      </div>
      <PageHeader
        className="print:hidden"
        title={`${test.title}: ${language}`}
        status={<TranslationStateBadge status={status} />}
        breadcrumbs={[
          { label: "Command Centre", href: "/admin" },
          { label: "Content", href: CONTENT_ADMIN_PATHS.content },
          { label: "Practice test translations", href: PRACTICE_TRANSLATIONS_ADMIN_PATH },
          { label: `${test.name} (${language})` },
        ]}
        meta={
          status.code ? (
            <>
              <span>
                Review code: <span className="font-mono font-semibold text-foreground" data-testid="review-code">{status.code}</span>
              </span>
              {review ? (
                <span>
                  Checked {reviewDate(review.checkedOn)} by {review.checkedBy} (recorded code {review.code})
                </span>
              ) : (
                <span>Not checked yet</span>
              )}
            </>
          ) : null
        }
        actions={
          status.translation
            ? [<PrintButton key="print" />, ...(viewable ? [{ label: "View on the website", href: practiceTestPath(test.slug, locale), variant: "outline" as const }] : [])]
            : undefined
        }
      />
      <LanguageTabs path={path} locale={locale} />
      {status.state === "stale" ? (
        <p role="status" className="rounded-xl border border-danger/40 bg-danger-soft p-4 text-sm text-danger-strong print:hidden">
          The text has changed since the check, so the website shows the English test. Ask the reviewer to check this sheet again, then send the developer the new review code.
        </p>
      ) : null}
      {status.translation ? (
        <>
          <p className="text-sm text-muted-foreground print:hidden">Only the sheet below is printed. On a phone, choose Print, then Save as PDF to share it.</p>
          <ReviewSheet test={test} translation={status.translation} locale={locale} code={status.code} />
        </>
      ) : (
        <EmptyState
          title={`No ${language} translation yet`}
          description="The website shows this test in English. Once a translation is written, its review sheet appears here for the reviewer to check."
        />
      )}
    </div>
  );
}

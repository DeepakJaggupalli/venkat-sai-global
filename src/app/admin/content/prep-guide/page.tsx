import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";

import { LanguageTabs, SHEET_PRINT_CSS } from "@/app/admin/content/practice-tests/_components/sheet";
import { FeatureOffNotice } from "@/components/admin/feature-off-notice";
import { PrintButton } from "@/components/public/seo-landing/print-button";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { PUBLIC_LOCALE_LABELS } from "@/i18n/config";
import { sp, type SearchParams } from "@/lib/http";
import { CONTENT_ADMIN_PATHS } from "@/modules/content/links";
import { requireStaff } from "@/modules/identity/authz";
import { TRANSLATED_PRACTICE_LOCALES } from "@/modules/practice-tests/locales";
import { prepGuidePath } from "@/modules/prep-guide/content";
import { PREP_GUIDE_TEXT } from "@/modules/prep-guide/english";
import { prepTranslationStatus } from "@/modules/prep-guide/localise";
import { prepGuideSheetRows } from "@/modules/prep-guide/sheet";
import { featureOff } from "@/modules/settings/feature-gate";

import { PREP_TRANSLATIONS_ADMIN_PATH, PrepReviewSheet, PrepStateBadge } from "./_components/review-sheet";

export const metadata: Metadata = { title: "Interview guide translations" };

const langSchema = z.enum(TRANSLATED_PRACTICE_LOCALES).default("te");

const HOW_TO_CHECK = [
  "Print the review sheet for a language below, or read it on screen.",
  "A native speaker checks every line against the English, starting with what workers never pay for and the safety basics: the meaning is the same, the words are the ones workers use on site, and the terms to keep in English letters are unchanged.",
  "They return their corrections. Once those are made, they sign the final sheet, which shows its review code.",
  "Send the developer the review code, the date and the reviewer's role (never a name). The developer records them, and the translation goes live only while the guide still matches that code. Keep the signed sheet in the office file: it is not sent or uploaded.",
] as const;

/**
 * /admin/content/prep-guide?lang=hi|te: whether the interview and trade test guide is live in Hindi and Telugu, and
 * the printable review sheet for one language. Read-only: translations are recorded in code
 * (src/modules/prep-guide/translations) once a native speaker has checked them. An unknown language is "not found".
 */
export default async function PrepGuideTranslationsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireStaff("content.view");
  const lang = langSchema.safeParse(sp(await searchParams, "lang"));
  if (!lang.success) notFound();
  const locale = lang.data;
  const language = PUBLIC_LOCALE_LABELS[locale].english;
  const status = prepTranslationStatus(locale);
  // The public page shows a translation only while both switches are on, so the link is hidden otherwise.
  const viewable = status.state === "published" && !(await featureOff("site.prep_guide", "site.prep_guide_languages"));

  return (
    <div className="space-y-6">
      <style>{SHEET_PRINT_CSS}</style>
      <div className="space-y-3 print:hidden">
        <FeatureOffNotice feature="site.prep_guide" />
        <FeatureOffNotice feature="site.prep_guide_languages" />
      </div>
      <PageHeader
        className="print:hidden"
        title="Interview guide translations"
        description="Hindi and Telugu versions of the free interview and trade test guide (/prepare). A translation is shown on the website only after a native speaker has checked it, and only while the guide is unchanged since that check. Until then visitors see the English guide."
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Content", href: CONTENT_ADMIN_PATHS.content }, { label: "Interview guide translations" }]}
        actions={[<PrintButton key="print" label="Print the review sheet" />, ...(viewable ? [{ label: "View on the website", href: prepGuidePath(locale), variant: "outline" as const }] : [])]}
      />

      <SectionCard title="Status" description="Whether the guide is live in each language. Open a language to see its review sheet." className="print:hidden">
        <ul className="divide-y divide-border">
          {TRANSLATED_PRACTICE_LOCALES.map((l) => {
            const s = prepTranslationStatus(l);
            const name = PUBLIC_LOCALE_LABELS[l].english;
            return (
              <li key={l} className="flex flex-wrap items-center justify-between gap-3 py-3" data-testid="prep-translation-status" data-locale={l} data-state={s.state}>
                <span className="font-medium text-foreground">{name}</span>
                <span className="flex flex-wrap items-center gap-3">
                  <PrepStateBadge status={s} />
                  <Link href={`${PREP_TRANSLATIONS_ADMIN_PATH}?lang=${l}`} className="font-medium text-teal-strong underline-offset-4 hover:underline">
                    Review sheet<span className="sr-only"> in {name}</span>
                  </Link>
                </span>
              </li>
            );
          })}
        </ul>
      </SectionCard>

      <LanguageTabs path={PREP_TRANSLATIONS_ADMIN_PATH} locale={locale} />
      {status.state === "stale" ? (
        <p role="status" className="rounded-xl border border-danger/40 bg-danger-soft p-4 text-sm text-danger-strong print:hidden">
          The guide has changed since the {language} check, so the website shows it in English. Ask the reviewer to check this sheet again, then send the developer the new review
          code.
        </p>
      ) : null}
      <p className="text-sm text-muted-foreground print:hidden">Only the sheet below is printed. On a phone, choose Print, then Save as PDF to share it.</p>
      <PrepReviewSheet locale={locale} status={status} rows={prepGuideSheetRows(PREP_GUIDE_TEXT, status.translation?.text ?? null)} />

      <SectionCard title="How to check a translation" className="print:hidden">
        <ol className="list-decimal space-y-2 pl-5 text-sm">
          {HOW_TO_CHECK.map((step) => (
            <li key={step}>{step}</li>
          ))}
        </ol>
      </SectionCard>
    </div>
  );
}

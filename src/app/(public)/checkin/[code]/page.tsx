import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { CareCheckinForm } from "@/components/care/checkin-form";
import { CareHelpContacts } from "@/components/care/help-contacts";
import { CheckinHelpSection } from "@/components/help-requests/checkin-help-section";
import { SalaryCheckLinkCard } from "@/components/salary-checks/checkin-link-card";
import { ReferFriendCheckinCard } from "@/components/referrals/checkin-link-card";
import { StoryCheckinCard } from "@/components/worker-stories/checkin-card";
import { LOCALES, LOCALE_LABELS } from "@/i18n/config";
import type { SearchParams } from "@/lib/http";
import { cn } from "@/lib/utils";
import { careFormLabels, careTranslator, checkinFormLabels, getCheckinT } from "@/modules/checkins/i18n";
import { isMonthKind } from "@/modules/checkins/labels";
import { getPublicCheckin } from "@/modules/checkins/service";
import { contractQuestionDue } from "@/modules/contract-checks/service";
import { salaryChecksOn } from "@/modules/salary-checks/queries";
import { salaryLinkPath } from "@/modules/salary-checks/rules";
import { requireFeature } from "@/modules/settings/feature-gate";

import { answerCheckinAction } from "./actions";

import { CheckinForm } from "./checkin-form";
import { CheckinFamilySection } from "./family-section";

export const metadata: Metadata = { title: "Check-in", robots: { index: false, follow: false }, referrer: "no-referrer" };

/**
 * A worker's private safety check-in (link sent on WhatsApp on the check-in days after travel), in English, Hindi or
 * Telugu (?lang=, else the saved language). Until the worker has answered it, it also asks whether the job and pay
 * are the same as the contract. A care check-in (care after flying: arrival, month 1, 3, 6) has its own heading and
 * questions (worker-care), the help contacts block and, on month check-ins, the salary question link; while care after
 * flying is off every check-in is the classic one.
 */
export default async function CheckinPage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<SearchParams> }) {
  await requireFeature("ops.worker_checkins");
  const [{ code }, sp] = await Promise.all([params, searchParams]);
  const c = await getPublicCheckin(code.toUpperCase());
  if (!c) notFound();
  const [{ t, locale }, askContract] = await Promise.all([getCheckinT(sp.lang), contractQuestionDue(c.code)]);
  const care = c.kind ? careTranslator(locale) : null;
  const count = c.questions.length + (askContract ? 1 : 0);
  const salaryHref = c.kind && isMonthKind(c.kind) && (await salaryChecksOn()) ? salaryLinkPath(c.code, locale) : null;
  return (
    <div lang={locale} className="container-page max-w-xl space-y-6 py-10 sm:py-14">
      <nav aria-label={t("language")} className="flex flex-wrap items-center gap-2 text-sm">
        <span className="text-muted-foreground">{t("language")}:</span>
        {LOCALES.map((l) => (
          <Link
            key={l}
            href={`/checkin/${c.code}?lang=${l}`}
            hrefLang={l}
            lang={l}
            aria-current={l === locale ? "true" : undefined}
            className={cn("rounded-full border px-3 py-1 font-medium transition-colors", l === locale ? "border-navy bg-navy text-white" : "border-border bg-white text-foreground hover:border-navy/40")}
          >
            {LOCALE_LABELS[l].label}
          </Link>
        ))}
      </nav>
      <header className="space-y-2">
        <p className="label-dot">{care ? care("eyebrow") : t("eyebrow")}</p>
        <h1 className="font-display text-3xl text-foreground">{t("hello", { name: c.firstName })}</h1>
        <p className="text-muted-foreground">
          {care && c.kind ? care(`intro.${c.kind}`, { count }) : t("intro", { days: c.dayMark, count })}
          {c.answered ? ` ${t("answeredBefore")}` : ""}
        </p>
      </header>
      <CheckinHelpSection code={c.code} locale={locale} />
      <SalaryCheckLinkCard code={c.code} locale={locale} />
      <ReferFriendCheckinCard code={c.code} locale={locale} />
      <StoryCheckinCard code={c.code} locale={locale} dayMark={c.dayMark} />
      {care && c.kind ? (
        <>
          <CareCheckinForm action={answerCheckinAction} code={c.code} questions={c.questions} askContract={askContract} salaryHref={salaryHref} labels={careFormLabels(t, care, c.kind)} />
          <CareHelpContacts countryCode={c.countryCode} locale={locale} />
        </>
      ) : (
        <CheckinForm code={c.code} askContract={askContract} labels={checkinFormLabels(t)} />
      )}
      <CheckinFamilySection code={c.code} locale={locale} />
    </div>
  );
}

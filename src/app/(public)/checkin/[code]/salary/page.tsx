import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { LanguageSwitch } from "@/components/public/language-switch";
import { WhatsAppButton } from "@/components/public/requirements/contact-buttons";
import { SalaryAnswerForm } from "@/components/salary-checks/salary-answer-form";
import { LOCALES } from "@/i18n/config";
import type { SearchParams } from "@/lib/http";
import { answerSalaryByLinkAction } from "@/modules/salary-checks/actions";
import { getSalaryT, salaryFormLabels } from "@/modules/salary-checks/i18n";
import { getPublicSalaryCheck } from "@/modules/salary-checks/queries";
import { monthLabel, officeSalaryMessage, salaryLinkPath, toMonthParam } from "@/modules/salary-checks/rules";
import { featureOn, requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = { title: "Salary check", robots: { index: false, follow: false }, referrer: "no-referrer" };

/**
 * A worker's monthly salary question (link sent on WhatsApp; any check-in code of their placement opens it), in
 * English, Hindi or Telugu (?lang=, else the saved language). Shows the month waiting for an answer, otherwise the
 * follow-up of a reported problem, otherwise that there is nothing to answer. Only the first name and the month are
 * shown: anyone holding the link sees this page.
 */
export default async function SalaryCheckPage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<SearchParams> }) {
  await requireFeature("ops.worker_checkins", "ops.salary_checks");
  const [{ code }, sp] = await Promise.all([params, searchParams]);
  const check = await getPublicSalaryCheck(code.toUpperCase());
  if (!check) notFound();
  const [{ t, locale }, helpOn] = await Promise.all([getSalaryT(sp.lang), featureOn("ops.help_requests")]);
  const checkinHref = `/checkin/${check.code}?lang=${locale}`;

  return (
    <div lang={locale} className="container-page max-w-xl space-y-6 py-10 sm:py-14" data-testid="salary-page">
      <LanguageSwitch path={salaryLinkPath(check.code)} locale={locale} label={t("language")} locales={LOCALES} />
      <header className="space-y-2">
        <p className="label-dot">{t("eyebrow")}</p>
        <h1 className="font-display text-3xl text-foreground">{t("hello", { name: check.firstName })}</h1>
        <p className="text-muted-foreground">{t("intro")}</p>
      </header>
      {check.due ? (
        <SalaryAnswerForm
          action={answerSalaryByLinkAction}
          hidden={{ code: check.code, month: toMonthParam(check.due.month), lang: locale }}
          labels={salaryFormLabels(t, monthLabel(check.due.month, locale))}
          whatsappMessage={officeSalaryMessage(monthLabel(check.due.month, "en"))}
          needHelpHref={helpOn ? checkinHref : null}
          idPrefix="salary"
        />
      ) : check.open ? (
        <section className="space-y-3 rounded-3xl border border-border bg-white p-6" data-testid="salary-open">
          <h2 className="text-lg font-semibold text-foreground">{t("open.title", { month: monthLabel(check.open.month, locale) })}</h2>
          <p className="text-sm text-muted-foreground">{t("open.text")}</p>
          <WhatsAppButton label={t("whatsapp")} message={officeSalaryMessage(monthLabel(check.open.month, "en"))} />
        </section>
      ) : (
        <section className="space-y-3 rounded-3xl border border-border bg-white p-6" data-testid="salary-none">
          <h2 className="text-lg font-semibold text-foreground">{t("none.title")}</h2>
          {check.answered ? <p className="text-sm text-foreground">{t("done.already", { month: monthLabel(check.answered.month, locale) })}</p> : null}
          <p className="text-sm text-muted-foreground">{t("none.text")}</p>
          <WhatsAppButton label={t("whatsapp")} />
        </section>
      )}
      <p className="text-sm">
        <Link href={checkinHref} className="font-semibold text-foreground underline underline-offset-4">
          {t("backToCheckin")}
        </Link>
      </p>
    </div>
  );
}

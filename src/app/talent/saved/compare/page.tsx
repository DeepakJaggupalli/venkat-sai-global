import { Check, Minus, X } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { z } from "zod";

import { EmployerLine, jobLocationText } from "@/components/jobs/job-card";
import { viewerTimeZone } from "@/components/jobs/job-detail-data";
import { enumLabel, intlLocale, salaryText, type Translate } from "@/components/jobs/labels";
import { formatLabel } from "@/components/messages/labels";
import { Callout } from "@/components/shared/callout";
import { PageHeader } from "@/components/shared/page-header";
import { VerificationBadge } from "@/components/shared/verification-badge";
import { getT } from "@/i18n/server";
import { formatDate, formatSalaryRange } from "@/lib/format";
import type { SearchParams } from "@/lib/http";
import { getPublicRates } from "@/modules/offer-check/rates";
import { approxInrMinor, formatRateInr, isGulfCurrency, isRateOld } from "@/modules/offer-check/rules";
import type { PublicRate } from "@/modules/offer-check/types";
import { compareRupeeLabels, getWorkerCompareT } from "@/modules/offer-compare/i18n";
import { getSavedJobsPair } from "@/modules/offer-compare/queries";
import type { PublicJobDetail } from "@/modules/jobs/types";
import { enabledFeatures, linkAllowed, requireFeature } from "@/modules/settings/feature-gate";
import { COMPARE_OFFERS_PATH } from "@/modules/worker-tools/registry";

import { requireOnboardedCandidate } from "../../_lib/guard";

type PageProps = { searchParams: Promise<SearchParams> };

const slug = z.string().trim().toLowerCase().min(1).max(200).regex(/^[a-z0-9][a-z0-9-]*$/);
const querySchema = z.object({ a: slug, b: slug });
const first = (value: string | string[] | undefined) => (Array.isArray(value) ? value[0] : value);
const LINK = "font-medium text-teal-strong underline-offset-4 hover:underline";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getWorkerCompareT();
  return { title: t("savedCompare.title") };
}

function Given({ value, t, jobsT }: { value: boolean | null; t: Translate; jobsT: Translate }) {
  const Icon = value === null ? Minus : value ? Check : X;
  const text = value === null ? jobsT("detail.notStated") : value ? t("answer.yes") : t("answer.no");
  return (
    <span className="flex items-center gap-1">
      <Icon aria-hidden="true" className="size-4 shrink-0" />
      {text}
    </span>
  );
}

/**
 * Two of the worker's own saved jobs side by side (talent.compare_saved_jobs). Both must be saved by this user and
 * still publicly listed, otherwise 404: the page never shows a job the user did not save. The details are the public
 * job page's (confidential employers stay hidden; salary only when shown). Rupee estimates per job, never added, only
 * while site.compare_offers_rupees is on and our office has a rate for the job's Gulf currency.
 */
export default async function CompareSavedJobsPage({ searchParams }: PageProps) {
  await requireFeature("talent.compare_saved_jobs");
  const { user, candidate } = await requireOnboardedCandidate();
  const sp = await searchParams;
  const parsed = querySchema.safeParse({ a: first(sp.a), b: first(sp.b) });
  if (!parsed.success) notFound();
  const { a, b } = parsed.data;
  const [{ t, locale }, jobsT, on, toolOn] = await Promise.all([getWorkerCompareT(), getT("talent-jobs"), enabledFeatures(), linkAllowed(COMPARE_OFFERS_PATH)]);
  const header = (
    <PageHeader title={t("savedCompare.title")} description={t("savedCompare.description")} backLink={{ label: t("savedCompare.back"), href: "/talent/saved" }} />
  );
  if (a === b) {
    return (
      <div className="space-y-6">
        {header}
        <Callout tone="warning" title={t("savedCompare.sameTitle")}>
          {t("savedCompare.sameBody")}
        </Callout>
      </div>
    );
  }
  const pair = await getSavedJobsPair(user, candidate.id, a, b);
  if (!pair) notFound();

  const rupeesOn = on.has("site.compare_offers_rupees");
  const [rates, rupeeLabels] = rupeesOn ? await Promise.all([getPublicRates(), compareRupeeLabels(t, locale)]) : [[] as PublicRate[], null];
  const loc = intlLocale(locale);
  const timeZone = viewerTimeZone(user);
  const notStated = jobsT("detail.notStated");
  const now = new Date();
  const usedRates = rates.filter((r) => pair.some((job) => job.salary?.currency === r.currency));

  const rupeeCell = (job: PublicJobDetail): ReactNode => {
    const salary = job.salary;
    const currency = salary?.currency;
    const rate = isGulfCurrency(currency) ? rates.find((r) => r.currency === currency) : undefined;
    if (!salary || !rate || !rupeeLabels) return <span className="text-muted-foreground">{notStated}</span>;
    // The rate's currency is the job's own currency: one conversion each, never added to anything.
    const inr = (minor: number | null) => (minor === null ? null : approxInrMinor(minor, rate.currency, rate.rateE4));
    const range = formatSalaryRange(inr(salary.minMinor), inr(salary.maxMinor), "INR", null, loc);
    if (!range) return <span className="text-muted-foreground">{notStated}</span>;
    const amount = jobsT(`salary.per.${salary.period}`, { amount: range });
    return (
      <>
        {formatLabel(t("savedCompare.rupeesAbout"), { amount, date: formatDate(rate.setAt, { locale: loc, timeZone: "Asia/Kolkata" }) })}
        {isRateOld(rate.setAt, now) ? <span className="mt-1 block text-xs font-medium text-warning-strong">{rupeeLabels.oldRate}</span> : null}
      </>
    );
  };

  const infoLabel = (job: PublicJobDetail) =>
    job.infoSource === "verified" ? jobsT("info.verified") : job.infoSource === "pending_review" ? jobsT("info.pendingReview") : jobsT("info.employerSupplied");

  const rows: { key: string; header: string; cell: (job: PublicJobDetail) => ReactNode }[] = [
    { key: "employer", header: t("savedCompare.employer"), cell: (job) => <EmployerLine job={job} t={jobsT} /> },
    { key: "place", header: jobsT("card.location"), cell: (job) => jobLocationText(job, jobsT) },
    { key: "salary", header: jobsT("card.salary"), cell: (job) => <span className="font-semibold">{salaryText(jobsT, job.salary, locale) ?? t("savedCompare.notShown")}</span> },
    ...(rupeeLabels && usedRates.length ? [{ key: "rupees", header: rupeeLabels.rowHeader, cell: rupeeCell }] : []),
    { key: "contract", header: jobsT("terms.contract"), cell: (job) => (job.contractDurationMonths ? jobsT("terms.months", { count: job.contractDurationMonths }) : notStated) },
    { key: "hours", header: jobsT("terms.hours"), cell: (job) => job.workingHours ?? notStated },
    { key: "food", header: t("fact.food_given"), cell: (job) => <Given value={job.foodProvided} t={t} jobsT={jobsT} /> },
    { key: "housing", header: t("fact.housing_given"), cell: (job) => <Given value={job.accommodationProvided} t={t} jobsT={jobsT} /> },
    { key: "transport", header: t("fact.transport_given"), cell: (job) => <Given value={job.transportProvided} t={t} jobsT={jobsT} /> },
    { key: "visa", header: jobsT("detail.sponsorship"), cell: (job) => enumLabel(jobsT, "visa", job.visaSponsorship) },
    { key: "deadline", header: jobsT("detail.applyBy"), cell: (job) => (job.closesAt ? formatDate(job.closesAt, { timeZone, locale: loc }) : jobsT("detail.noDeadline")) },
    { key: "source", header: t("savedCompare.source"), cell: (job) => <VerificationBadge state={job.infoSource} label={infoLabel(job)} /> },
    {
      key: "agent",
      header: jobsT("agent.title"),
      cell: (job) =>
        !job.isOverseas ? (
          <span className="text-muted-foreground">{t("savedCompare.notOverseas")}</span>
        ) : job.recruitingAgent ? (
          <>
            {job.recruitingAgent.name}
            <span className="mt-1 block text-xs text-muted-foreground">
              {jobsT("agent.certificate")}: <span className="font-mono">{job.recruitingAgent.certificateNumber}</span>
            </span>
          </>
        ) : (
          <span className="text-warning-strong">{t("savedCompare.agentNotRecorded")}</span>
        ),
    },
  ];

  return (
    <div className="space-y-6">
      {header}
      <div className="overflow-x-auto rounded-xl border bg-card p-4 shadow-xs sm:p-6">
        <table className="w-full min-w-[34rem] border-collapse" data-testid="compare-saved-table">
          <caption className="sr-only">{t("savedCompare.caption")}</caption>
          <thead className="border-b-2 border-border">
            <tr>
              <th scope="col" className="w-[22%] py-3 pr-4 text-left align-bottom text-sm font-semibold text-muted-foreground">
                {t("result.rowHeader")}
              </th>
              {pair.map((job) => (
                <th key={job.id} scope="col" className="w-[39%] py-3 pr-4 text-left align-bottom">
                  <Link href={`/talent/jobs/${job.slug}`} className={`text-base ${LINK}`}>
                    {job.title}
                  </Link>
                  <span className="block font-mono text-xs font-normal text-muted-foreground">{job.code}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.key} className="border-b border-border last:border-b-0" data-testid={`compare-saved-row-${row.key}`}>
                <th scope="row" className="py-3 pr-4 text-left align-top text-sm font-semibold text-foreground">
                  {row.header}
                </th>
                {pair.map((job) => (
                  <td key={job.id} className="py-3 pr-4 align-top text-sm text-foreground">
                    {row.cell(job)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {rupeeLabels && usedRates.length ? (
        <div className="space-y-1 text-xs text-muted-foreground">
          <p>{rupeeLabels.notAdded}</p>
          {usedRates.map((rate) => (
            <p key={rate.currency}>{formatLabel(rupeeLabels.rate, { currency: rate.currency, rate: formatRateInr(rate.rateE4, loc), date: formatDate(rate.setAt, { locale: loc, timeZone: "Asia/Kolkata" }) })}</p>
          ))}
          <p>{rupeeLabels.disclaimer}</p>
        </div>
      ) : null}
      <p className="text-sm text-muted-foreground">{t("savedCompare.checkNote")}</p>
      {toolOn ? (
        <p className="text-sm">
          <Link href={`${COMPARE_OFFERS_PATH}?lang=${locale}`} className={LINK}>
            {t("savedCompare.compareLetters")}
          </Link>
        </p>
      ) : null}
    </div>
  );
}

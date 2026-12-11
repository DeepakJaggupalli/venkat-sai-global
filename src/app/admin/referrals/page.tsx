import { CircleSlash, FileSpreadsheet, Gift, Link2, Settings2, Users } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { ActionDialog } from "@/components/admin/action-dialog";
import { FeatureOffNotice } from "@/components/admin/feature-off-notice";
import { ActionForm } from "@/components/admin/action-form";
import { EmptyState } from "@/components/shared/empty-state";
import { FilterBar, FilterChips, FilterPendingRegion, FilterScope, FilterSelect, SearchInput } from "@/components/shared/filters";
import { LinkTabs } from "@/components/shared/link-tabs";
import { PageHeader } from "@/components/shared/page-header";
import { Pagination } from "@/components/shared/pagination";
import { Button } from "@/components/ui/button";
import { parsePage, withParams, type SearchParams } from "@/lib/http";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { monthlyLimit } from "@/modules/referrals/attribute";
import { getReferrerSummary, listReferredCvs, listReferrers, referralSummary } from "@/modules/referrals/queries";
import {
  NOT_COUNTED_OUTCOMES,
  REFERRAL_OUTCOME_LABELS,
  REFERRAL_PAYOUT_CURRENCIES,
  referralFiltersSchema,
  REFERRER_SOURCE_LABELS,
  REFERRER_SOURCE_VALUES,
  REFERRER_STATUS_LABELS,
  REFERRER_STATUS_VALUES,
  REWARD_STATUS_LABELS,
  REWARD_STATUSES,
} from "@/modules/referrals/schemas";
import { getReferralRewardText } from "@/modules/referrals/service";
import { listNotCountedReferrals } from "@/modules/referrals/worker-queries";
import { currencyOptions } from "@/modules/taxonomy/queries";

import { linkCvToReferrerAction } from "./actions";
import { NotCountedTable } from "./_components/not-counted-table";
import { ReferredTable } from "./_components/referred-table";
import { paidTotalsText, ReferrersTable } from "./_components/referrers-table";
import { TOUCH } from "./_components/touch";

export const metadata: Metadata = { title: "Referrals" };

const rewardOptions = REWARD_STATUSES.map((value) => ({ value, label: REWARD_STATUS_LABELS[value] }));
const statusOptions = REFERRER_STATUS_VALUES.map((value) => ({ value, label: REFERRER_STATUS_LABELS[value] }));
const sourceOptions = REFERRER_SOURCE_VALUES.map((value) => ({ value, label: REFERRER_SOURCE_LABELS[value] }));
const outcomeOptions = NOT_COUNTED_OUTCOMES.map((value) => ({ value, label: REFERRAL_OUTCOME_LABELS[value] }));

function str(value: string | string[] | undefined): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function Tile({ label, value, detail, href, tone }: { label: string; value: number; detail?: string; href: string; tone?: "due" }) {
  return (
    <Link
      href={href}
      className={
        tone === "due" && value > 0
          ? "flex min-h-20 flex-col justify-center rounded-xl border border-warning/50 bg-warning-soft px-4 py-3 shadow-xs transition-colors hover:border-warning"
          : "flex min-h-20 flex-col justify-center rounded-xl border border-border bg-card px-4 py-3 shadow-xs transition-colors hover:border-teal/40"
      }
    >
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <span className="font-heading text-2xl font-semibold tabular-nums text-foreground">{value}</span>
      {detail ? <span className="text-xs text-muted-foreground">{detail}</span> : null}
    </Link>
  );
}

export default async function ReferralsPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const ctx = await requireStaff("candidates.manage");
  const sp = await searchParams;
  const filters = referralFiltersSchema.parse({
    view: str(sp.view),
    reward: str(sp.reward),
    status: str(sp.status),
    referrer: str(sp.referrer),
    outcome: str(sp.outcome),
    source: str(sp.source),
    q: str(sp.q),
  });
  const page = parsePage(sp, { defaultSize: 25 });
  const showReferrers = filters.view === "referrers";
  const showNotCounted = filters.view === "not_counted";
  const [summary, rewardText, currencies, referred, people, notCounted, referrer, limit] = await Promise.all([
    referralSummary(ctx),
    getReferralRewardText(),
    currencyOptions(),
    showReferrers || showNotCounted ? null : listReferredCvs(ctx, filters, page),
    showReferrers ? listReferrers(ctx, filters, page) : null,
    showNotCounted ? listNotCountedReferrals(ctx, filters, page) : null,
    filters.referrer && !showReferrers ? getReferrerSummary(ctx, filters.referrer) : null,
    monthlyLimit(),
  ]);
  const payoutCurrencies = REFERRAL_PAYOUT_CURRENCIES.flatMap((code) => {
    const found = currencies.find((c) => c.value === code);
    return found ? [found] : [];
  });
  const canContact = staffCan(ctx, "candidates.view_contact");
  const canSettings = staffCan(ctx, "settings.view");
  const exportHref = withParams(
    "/admin/referrals/export",
    {},
    showReferrers ? { view: "referrers", status: filters.status, source: filters.source, q: filters.q } : { reward: filters.reward, referrer: filters.referrer, q: filters.q },
  );

  return (
    <div className="space-y-6">
      <FeatureOffNotice feature="site.referrals" />
      <PageHeader
        title="Referrals"
        description="People who refer friends through their link (from /refer, the People Portal or a check-in link), the CVs that did not count, and the rewards due when a friend departs for a job abroad."
        actions={[
          <ActionDialog
            key="link"
            title="Add a referral by hand"
            description="For a friend who applied without the link (walk-in, WhatsApp). Copy the CV reference from CV submissions and the code from the referrer's link. If the CV already has a referrer, it moves to this one."
            trigger={
              <Button variant="outline" size="sm" className={TOUCH} data-testid="referral-link-cv">
                <Link2 aria-hidden="true" />
                Add a referral
              </Button>
            }
          >
            <ActionForm
              action={linkCvToReferrerAction}
              submitLabel="Add referral"
              fields={[
                { name: "cvReference", label: "CV reference", required: true, placeholder: "VSG-CV-000123" },
                { name: "referralCode", label: "Referrer's code", required: true, placeholder: "7KQ2MX", defaultValue: referrer?.code ?? null, hint: "The 6 letters and numbers at the end of their link." },
              ]}
            />
          </ActionDialog>,
          // The Not counted list has no download: it is a short work list (the CV pages have the details).
          ...(showNotCounted
            ? []
            : [
                <Button key="excel" asChild variant="outline" size="sm" className={TOUCH}>
                  <a href={exportHref} rel="nofollow" data-testid="download-excel">
                    <FileSpreadsheet aria-hidden="true" />
                    Download Excel
                  </a>
                </Button>,
              ]),
        ]}
      />

      <nav aria-label="Referral totals" className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Tile label="Rewards due now" value={summary.due} href="/admin/referrals?reward=due" tone="due" detail={summary.due ? "Pay and mark paid" : "Nothing to pay"} />
        <Tile label="Rewards paid" value={summary.paid} href="/admin/referrals?reward=paid" detail={summary.paidTotals.length ? paidTotalsText(summary.paidTotals) : undefined} />
        <Tile label="In progress" value={summary.inProgress} href="/admin/referrals?reward=in_progress" detail={`${summary.referred} referred in total`} />
        <Tile label="Referrers" value={summary.referrers} href="/admin/referrals?view=referrers" detail={summary.blockedReferrers ? `${summary.blockedReferrers} blocked` : undefined} />
        <Tile label="Not counted" value={summary.notCounted} href="/admin/referrals?view=not_counted" detail={`Limit ${limit} a month per link`} />
      </nav>

      <section aria-label="Reward shown on the website" className="flex flex-col gap-2 rounded-xl border border-border bg-card p-4 text-sm sm:flex-row sm:items-center sm:justify-between">
        <p className="flex items-start gap-2">
          <Gift className="mt-0.5 size-4 shrink-0 text-teal-strong" aria-hidden="true" />
          {rewardText ? (
            <span>
              The <Link href="/refer" className="font-medium text-navy underline underline-offset-4">Refer a friend</Link> page says: <strong className="font-semibold">Reward: {rewardText}</strong>
            </span>
          ) : (
            <span>
              The <Link href="/refer" className="font-medium text-navy underline underline-offset-4">Refer a friend</Link> page shows no reward amount yet. Write one in Settings when the owner decides it.
            </span>
          )}
        </p>
        {canSettings ? (
          <Button asChild variant="outline" size="sm" className={TOUCH}>
            <Link href="/admin/settings#group-referrals">
              <Settings2 aria-hidden="true" />
              Change reward text
            </Link>
          </Button>
        ) : null}
      </section>

      {!canContact ? <p className="text-sm text-muted-foreground">Mobile numbers are hidden: they need the permission to view candidate contact details.</p> : null}

      <LinkTabs
        label="Referral views"
        items={[
          { href: "/admin/referrals", label: "Referred people", count: summary.referred },
          { href: "/admin/referrals?view=referrers", label: "Referrers", count: summary.referrers },
          { href: "/admin/referrals?view=not_counted", label: "Not counted", count: summary.notCounted },
        ]}
      />

      {referrer ? (
        <p className="text-sm text-foreground" data-testid="referral-filter-referrer">
          {showNotCounted ? "Showing CVs not counted for" : "Showing people referred by"} <strong className="font-semibold">{referrer.name}</strong> (
          <span className="font-mono">{referrer.code}</span>).{" "}
          <Link href={showNotCounted ? "/admin/referrals?view=not_counted" : "/admin/referrals"} className="font-medium text-navy underline underline-offset-4">
            Show everyone
          </Link>
        </p>
      ) : null}

      <FilterScope>
        {showReferrers ? (
          <>
            <FilterBar paramKeys={["q", "status", "source"]} search={<SearchInput label="Search by name, mobile or code" />}>
              <FilterSelect param="status" label="Status" allLabel="Any status" options={statusOptions} />
              <FilterSelect param="source" label="Link made on" allLabel="Any source" options={sourceOptions} />
            </FilterBar>
            <FilterChips
              filters={[
                { param: "status", label: "Status", options: statusOptions },
                { param: "source", label: "Link made on", options: sourceOptions },
              ]}
            />
          </>
        ) : showNotCounted ? (
          <>
            <FilterBar paramKeys={["q", "outcome"]} search={<SearchInput label="Search by name, CV reference, trade, referrer or code" />}>
              <FilterSelect param="outcome" label="Reason" allLabel="Any reason" options={outcomeOptions} />
            </FilterBar>
            <FilterChips filters={[{ param: "outcome", label: "Reason", options: outcomeOptions }]} />
          </>
        ) : (
          <>
            <FilterBar paramKeys={["q", "reward"]} search={<SearchInput label="Search by name, CV reference, trade, referrer or code" />}>
              <FilterSelect param="reward" label="Reward" allLabel="Any reward status" options={rewardOptions} />
            </FilterBar>
            <FilterChips filters={[{ param: "reward", label: "Reward", options: rewardOptions }]} />
          </>
        )}
        <FilterPendingRegion>
          {notCounted ? (
            <NotCountedTable
              items={notCounted.items}
              empty={
                <EmptyState
                  icon={<CircleSlash />}
                  title={filters.q || filters.outcome || filters.referrer ? "No CVs match these filters" : "Every referred CV counted"}
                  description="CVs that came through a link but used the referrer's own number, came from someone who applied before, or went over the monthly limit appear here."
                />
              }
              footer={<Pagination pathname="/admin/referrals" searchParams={sp} page={notCounted.page} pageCount={notCounted.pageCount} total={notCounted.total} pageSize={notCounted.pageSize} itemLabel="CVs" />}
            />
          ) : people ? (
            <ReferrersTable
              items={people.items}
              monthlyLimit={limit}
              empty={
                <EmptyState
                  icon={<Users />}
                  title={filters.q || filters.status || filters.source ? "No referrers match these filters" : "No referrers yet"}
                  description="People who get their link at /refer, in the People Portal or from a check-in link appear here."
                />
              }
              footer={<Pagination pathname="/admin/referrals" searchParams={sp} page={people.page} pageCount={people.pageCount} total={people.total} pageSize={people.pageSize} itemLabel="referrers" />}
            />
          ) : referred ? (
            <ReferredTable
              items={referred.items}
              currencies={payoutCurrencies}
              rewardText={rewardText}
              empty={
                <EmptyState
                  icon={<Gift />}
                  title={filters.q || filters.reward || filters.referrer ? "No referred CVs match these filters" : "No referred CVs yet"}
                  description="CVs sent through a referral link (/r/CODE) appear here, with rewards due at the top."
                />
              }
              footer={<Pagination pathname="/admin/referrals" searchParams={sp} page={referred.page} pageCount={referred.pageCount} total={referred.total} pageSize={referred.pageSize} itemLabel="referred CVs" />}
            />
          ) : null}
        </FilterPendingRegion>
      </FilterScope>
    </div>
  );
}

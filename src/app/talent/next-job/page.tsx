import { Megaphone, PlaneLanding } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { unstable_rethrow } from "next/navigation";
import type { ReactNode } from "react";

import { RecentList, SectionCard, type RecentItem } from "@/components/dashboard";
import { intlLocale } from "@/components/jobs/labels";
import { loadPosterPage, type PosterCard } from "@/components/public/requirements/data";
import { nextJobFormLabels, withdrawLabels } from "@/components/returning-workers/labels";
import { NextJobForm, type NextJobFormDefaults } from "@/components/returning-workers/next-job-form";
import { WithdrawReturnButton } from "@/components/returning-workers/withdraw-button";
import { Callout } from "@/components/shared/callout";
import { KeyValueList } from "@/components/shared/key-value-list";
import { PageHeader } from "@/components/shared/page-header";
import { getLocale, getT, type TFunction } from "@/i18n/server";
import { formatDate } from "@/lib/format";
import { sp, type SearchParams } from "@/lib/http";
import { logger } from "@/lib/logger";
import { orderCountryOptions } from "@/modules/help-requests/rules";
import { getOwnReturnState, officeToday, type OwnPlacement, type ReturnRow } from "@/modules/returning-workers/queries";
import { dateBounds, NEXT_JOB_PATH } from "@/modules/returning-workers/rules";
import { linkAllowed, requireFeature } from "@/modules/settings/feature-gate";
import { countryOptions, listCountries } from "@/modules/taxonomy/queries";

import { postersForTrades } from "../_lib/dashboard";
import { requireOnboardedCandidate } from "../_lib/guard";
import { reportMyReturnAction, withdrawMyReturnAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("worker-return");
  return { title: t("page.title") };
}

/** Destination countries first (Gulf order), plus any country already saved on the return. */
async function countryChoices(saved: readonly string[]): Promise<{ value: string; label: string }[]> {
  const destinations = (await listCountries({ destinationsOnly: true })).map((c) => ({ value: c.code, label: c.name }));
  const all = await countryOptions();
  const base = destinations.length ? destinations : all;
  const extra = all.filter((o) => saved.includes(o.value) && !base.some((b) => b.value === o.value));
  return orderCountryOptions([...base, ...extra]);
}

/** Requirement posters for the worker's trades; the latest ones when nothing matches. Fails soft. */
async function postersFor(trades: readonly string[]): Promise<{ items: PosterCard[]; matched: boolean } | null> {
  if (!(await linkAllowed("/requirements"))) return null;
  try {
    const page = await loadPosterPage({ page: 1, pageSize: 24 });
    return postersForTrades(page.items, trades, 3);
  } catch (error) {
    unstable_rethrow(error);
    logger.warn("Next job posters failed", { errorName: error instanceof Error ? error.name : typeof error });
    return null;
  }
}

function defaultsFor(row: ReturnRow | null, placement: OwnPlacement): NextJobFormDefaults {
  const open = row && row.status !== "closed";
  return {
    situation: open ? (row.status === "available" ? "back" : "abroad") : null,
    returnedOn: open ? row.returnedOn : null,
    availableFrom: open ? row.availableFrom : null,
    contractEndsOn: open ? row.contractEndsOn : null,
    countryCodes: row?.countryCodes ?? [],
    trades: row?.trades.length ? row.trades : [placement.trade],
    note: open ? row.workerNote : null,
  };
}

function LastJob({ placement, t, date }: { placement: OwnPlacement; t: TFunction; date: (iso: string) => string }) {
  return (
    <SectionCard icon={PlaneLanding} title={t("lastJob.title")} description={t("lastJob.reference", { code: placement.code })}>
      <div className="space-y-4" data-testid="next-job-last-job">
        <KeyValueList
          items={[
            { label: t("lastJob.trade"), value: placement.trade },
            { label: t("lastJob.country"), value: placement.countryName ?? t("lastJob.notGiven") },
            { label: t("lastJob.travelled"), value: date(placement.departedOn) },
          ]}
        />
        <p className="text-sm text-muted-foreground">
          {t("page.profileText")}{" "}
          <Link href="/talent/profile" className="font-medium text-teal-strong underline underline-offset-4">
            {t("page.profileLink")}
          </Link>
        </p>
      </div>
    </SectionCard>
  );
}

/**
 * People Portal "Your next job": a worker we placed abroad (the latest Departed CV with the account's VERIFIED phone
 * number) tells us they are back, or when their contract ends. Reached from the home card; no menu item. Adults only.
 * The worker sees the reference, trade, country and travel date of the placement, never the employer.
 */
export default async function NextJobPage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  await requireFeature("ops.returning_workers");
  const { user, gate } = await requireOnboardedCandidate();
  const [t, locale, params] = await Promise.all([getT("worker-return"), getLocale(), searchParams]);
  const header = <PageHeader title={t("page.title")} description={t("page.description")} />;
  const notice = (body: ReactNode) => (
    <div className="space-y-6">
      {header}
      <div className="max-w-3xl">{body}</div>
    </div>
  );

  if (gate.minor) return notice(<Callout tone="info">{t("page.minor")}</Callout>);
  if (!user.phone || !user.phoneVerifiedAt) {
    return notice(
      <Callout tone="info" action={{ label: t("page.verifyPhoneLink"), href: "/account#contact" }}>
        <span data-testid="next-job-verify-phone">{t("page.verifyPhone")}</span>
      </Callout>,
    );
  }
  const state = await getOwnReturnState(user);
  if (state.kind === "none") {
    const canApply = await linkAllowed("/send-cv");
    return notice(
      <Callout tone="info" action={canApply ? { label: t("page.notPlacedLink"), href: "/send-cv" } : undefined}>
        <span data-testid="next-job-not-placed">{t("page.notPlaced")}</span>
      </Callout>,
    );
  }
  if (state.kind === "new_journey") {
    return notice(
      <Callout tone="info" action={{ label: t("page.dashboardLink"), href: "/talent" }}>
        <span data-testid="next-job-new-journey">{t("page.newJourney", { code: state.code })}</span>
      </Callout>,
    );
  }

  const { placement, row } = state;
  const open = row !== null && row.status !== "closed";
  const editing = !open || sp(params, "edit") === "1";
  const loc = intlLocale(locale);
  const date = (iso: string) => formatDate(iso, { timeZone: "UTC", locale: loc });
  const today = officeToday();
  const bounds = dateBounds(today);
  const [countries, posters] = await Promise.all([countryChoices(row?.countryCodes ?? []), postersFor([...(row?.trades ?? []), placement.trade])]);
  const countryName = new Map(countries.map((c) => [c.value, c.label]));

  const posterItems: RecentItem[] = (posters?.items ?? []).map((p) => ({
    id: p.id,
    title: p.title,
    meta: [p.countryName, p.trades.map((x) => x.trade).slice(0, 3).join(", ") || null, p.applyBy ? t("requirements.applyBy", { date: date(p.applyBy) }) : null].filter(Boolean).join(" · "),
    href: p.href,
    at: p.publishedAt,
  }));

  return (
    <div className="space-y-6">
      {header}
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-6">
          {open && !editing ? (
            <SectionCard
              icon={PlaneLanding}
              title={row.status === "available" ? t("status.availableTitle") : t("status.abroadTitle", { date: date(row.contractEndsOn ?? today) })}
            >
              <div className="space-y-4" data-testid="next-job-status">
                <p className="text-sm text-foreground">{row.status === "available" ? t("status.availableText", { date: date(row.availableFrom ?? today) }) : t("status.abroadText")}</p>
                <KeyValueList
                  items={[
                    { label: t("status.countries"), value: row.countryCodes.length ? row.countryCodes.map((c) => countryName.get(c) ?? c).join(", ") : t("status.anyCountry") },
                    { label: t("status.trades"), value: row.trades.join(", ") },
                  ]}
                />
                <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
                  <Link
                    href={`${NEXT_JOB_PATH}?edit=1#next-job-form-title`}
                    className="inline-flex min-h-11 items-center justify-center rounded-full bg-navy px-5 font-semibold text-white hover:bg-navy/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                    data-testid="next-job-change"
                  >
                    {t("status.change")}
                  </Link>
                  <WithdrawReturnButton action={withdrawMyReturnAction} labels={withdrawLabels(t)} />
                </div>
              </div>
            </SectionCard>
          ) : (
            <section aria-labelledby="next-job-form-title" className="space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-6">
              <h2 id="next-job-form-title" className="font-heading text-lg font-semibold text-foreground">
                {t("form.title")}
              </h2>
              <NextJobForm
                action={reportMyReturnAction}
                labels={nextJobFormLabels(t)}
                countries={countries}
                defaults={defaultsFor(row, placement)}
                bounds={{ ...bounds, returnedOn: { min: placement.departedOn, max: bounds.returnedOn.max } }}
                cancelHref={open ? NEXT_JOB_PATH : undefined}
              />
            </section>
          )}
        </div>
        <aside>
          <LastJob placement={placement} t={t} date={date} />
        </aside>
      </div>
      {posters ? (
        <RecentList
          title={posters.matched ? t("requirements.title") : t("requirements.latestTitle")}
          icon={Megaphone}
          items={posterItems}
          limit={3}
          viewAll={{ label: t("requirements.viewAll"), href: "/requirements" }}
          empty={{ title: t("requirements.empty"), icon: Megaphone }}
        />
      ) : null}
    </div>
  );
}

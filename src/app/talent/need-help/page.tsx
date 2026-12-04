import type { Metadata } from "next";
import Link from "next/link";

import { HelpNumbers } from "@/components/help-requests/help-numbers";
import { HelpRequestForm } from "@/components/help-requests/help-request-form";
import { getOfficeContact } from "@/components/help-requests/office-contact";
import { helpWhatsappMessage, workerHelpLabels } from "@/components/help-requests/worker-labels";
import { intlLocale } from "@/components/jobs/labels";
import { Callout } from "@/components/shared/callout";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import type { Tone } from "@/components/shared/tones";
import { getLocale, getT } from "@/i18n/server";
import { env } from "@/lib/env";
import { formatDate } from "@/lib/format";
import { helpContactsFor } from "@/modules/help-requests/help-lines";
import { getPortalHelpContext } from "@/modules/help-requests/queries";
import { orderCountryOptions, sentAgo, workerStatusKey, type WorkerStatusKey } from "@/modules/help-requests/rules";
import { requireFeature } from "@/modules/settings/feature-gate";
import { countryOptions } from "@/modules/taxonomy/queries";

import { requireOnboardedCandidate } from "../_lib/guard";
import { sendHelpFromPortalAction } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("worker-help");
  return { title: t("page.title") };
}

const STATUS_TONE: Record<WorkerStatusKey, Tone> = { waiting: "warning", working: "info", closed: "success" };

/**
 * "I need help" in the People Portal: the one-tap form, the worker's open request and earlier ones (code, state and
 * dates only), and the help numbers with official sources. Questions that are not urgent go to Support.
 * No analytics for this flow: data-analytics-ignore keeps clicks, form events and heatmaps of this page out of
 * analytics, and the path is in EXCLUDED_PATH_PREFIXES (modules/analytics/privacy-rules.ts), so no page view either.
 */
export default async function NeedHelpPage() {
  await requireFeature("ops.help_requests");
  const { user } = await requireOnboardedCandidate();
  const [t, locale, ctx, countries, office] = await Promise.all([getT("worker-help"), getLocale(), getPortalHelpContext(user), countryOptions(), getOfficeContact()]);
  const labels = workerHelpLabels(t, { phoneLast4: ctx.phoneLast4 });
  const timeZone = user.timezone ?? env().DEFAULT_TIMEZONE;
  const date = (d: Date) => formatDate(d, { timeZone, locale: intlLocale(locale) });
  const open = ctx.openRequest;
  const earlier = ctx.history.filter((h) => h.code !== open?.code);

  return (
    <div className="space-y-6" data-analytics-ignore>
      <PageHeader title={t("page.title")} description={t("page.description")} />
      <Callout tone="warning" title={t("danger.title")}>
        {t("danger.body")}
      </Callout>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-6">
          {open ? (
            <div className="space-y-1 rounded-2xl border border-info/30 bg-info-soft p-4" data-testid="help-open-request">
              <p className="font-semibold text-foreground">{t("open.title", { code: open.code })}</p>
              <p className="text-sm text-foreground">{open.status === "open" ? t("open.waiting", { time: sentAgo(open.createdAt, new Date(), locale) }) : t("open.working")}</p>
            </div>
          ) : null}
          <section aria-labelledby="need-help-form-title" className="space-y-4 rounded-2xl border border-border bg-card p-4 sm:p-6">
            <h2 id="need-help-form-title" className="sr-only">
              {t("page.title")}
            </h2>
            <HelpRequestForm action={sendHelpFromPortalAction} labels={labels.form} countries={orderCountryOptions(countries)} defaultCountry={ctx.countryCode} officeWhatsapp={office.whatsapp.e164} />
          </section>
          {earlier.length ? (
            <section aria-labelledby="need-help-history" className="space-y-3 rounded-2xl border border-border bg-card p-4 sm:p-6" data-testid="help-history">
              <h2 id="need-help-history" className="font-heading text-lg font-semibold text-foreground">
                {t("history.title")}
              </h2>
              <ul className="divide-y divide-border">
                {earlier.map((h) => {
                  const key = workerStatusKey(h.status);
                  return (
                    <li key={h.code} className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm">
                      <span className="font-medium text-foreground">{h.code}</span>
                      <span className="text-muted-foreground">{h.resolvedAt ? t("history.closed", { date: date(h.resolvedAt) }) : t("history.sent", { date: date(h.createdAt) })}</span>
                      <StatusBadge size="sm" tone={STATUS_TONE[key]}>
                        {t(`status.${key}`)}
                      </StatusBadge>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}
          <p className="text-sm text-muted-foreground">
            {t("page.notUrgent")}{" "}
            <Link href="/talent/support/new" className="font-medium text-teal-strong underline underline-offset-4">
              {t("page.support")}
            </Link>
          </p>
        </div>
        <aside>
          <HelpNumbers contacts={helpContactsFor(ctx.countryCode)} labels={labels.numbers} office={office} whatsappMessage={helpWhatsappMessage(t, open?.code)} />
        </aside>
      </div>
    </div>
  );
}

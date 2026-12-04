import { CalendarCheck, Globe2, HeartHandshake, LockKeyhole, MapPin, PhoneCall } from "lucide-react";
import type { Metadata } from "next";
import { cache } from "react";

import { intlLocale } from "@/components/jobs/labels";
import { WhatsAppButton } from "@/components/public/requirements/contact-buttons";
import { LOCALE_LABELS, LOCALES, type Locale } from "@/i18n/config";
import { env } from "@/lib/env";
import { formatDate } from "@/lib/format";
import { sp, type SearchParams } from "@/lib/http";
import { familyLocale, familyT } from "@/modules/family-contacts/i18n";
import { getFamilyPage } from "@/modules/family-contacts/queries";
import { countryLabel, NOT_TRAVELLING_GRACE_DAYS } from "@/modules/family-contacts/rules";
import { familyKeepDays } from "@/modules/family-contacts/service";
import { BEFORE_YOU_FLY } from "@/modules/seo-landing/content/before-you-fly";
import { featureOn, requireFeature } from "@/modules/settings/feature-gate";

import { MessagesSwitch } from "./messages-switch";
import { FamilyReportForm } from "./report-form";

type FamilyPageProps = { params: Promise<{ token: string }>; searchParams: Promise<SearchParams> };

/** One lookup per request for the metadata and the page. */
const loadFamilyPage = cache((token: string) => getFamilyPage(token));

/** ?lang= (en, hi, te), else the language chosen when the contact was added. */
async function pageContext({ params, searchParams }: FamilyPageProps) {
  const [{ token }, query] = await Promise.all([params, searchParams]);
  const page = await loadFamilyPage(token);
  const locale = familyLocale(sp(query, "lang"), page?.language ?? "en");
  return { token, page, locale, t: familyT(locale) };
}

// A private link sent to one family member: never indexed, and the token is not passed on to other sites.
export async function generateMetadata(props: FamilyPageProps): Promise<Metadata> {
  const { t } = await pageContext(props);
  return { title: t("family.metaTitle"), robots: { index: false, follow: false }, referrer: "no-referrer" };
}

const CARD = "space-y-3 rounded-3xl border border-border bg-white p-5 sm:p-6";

/** English, हिन्दी, తెలుగు: switch the page language (?lang=). */
function LanguageSwitch({ current, label }: { current: Locale; label: string }) {
  return (
    <nav aria-label={label} className="flex flex-wrap items-center gap-2 text-sm">
      <Globe2 aria-hidden="true" className="size-4 text-muted-foreground" />
      {LOCALES.map((l) => (
        <a
          key={l}
          href={`?lang=${l}`}
          lang={l}
          aria-current={l === current ? "true" : undefined}
          className="inline-flex min-h-11 items-center rounded-full border border-border px-3 font-medium text-foreground hover:border-teal/50 aria-[current=true]:border-teal aria-[current=true]:bg-teal-soft"
        >
          {LOCALE_LABELS[l].label}
        </a>
      ))}
    </nav>
  );
}

/**
 * /family/<signed token>: the private page of one family member of a worker abroad. Shows only the worker's first
 * name, the country and the date of the last safe check-in; offers "We cannot reach them" (the staff help queue),
 * WhatsApp, the Government of India help lines and "Stop messages". In the family's language (?lang= or the language
 * chosen when the contact was added).
 */
export default async function FamilyPage(props: FamilyPageProps) {
  await requireFeature("ops.worker_checkins", "ops.family_contacts");
  const { token, page, locale, t } = await pageContext(props);

  if (!page) {
    return (
      <div lang={locale} className="container-page max-w-2xl space-y-6 py-10 sm:py-14">
        <LanguageSwitch current={locale} label={t("family.languages")} />
        <div role="status" className={CARD} data-testid="family-link-invalid">
          <h1 className="font-heading text-2xl font-bold text-foreground">{t("family.invalid.title")}</h1>
          <p className="text-base text-foreground">{t("family.invalid.text")}</p>
          <WhatsAppButton label={t("family.whatsapp")} className="min-h-14 text-lg" />
        </div>
      </div>
    );
  }

  const [keepDays, reportOn] = await Promise.all([familyKeepDays(), featureOn("ops.help_requests")]);
  const name = page.workerFirstName;
  const country = countryLabel(page.countryCode, page.countryName, locale);
  const date = (d: Date) => formatDate(d, { timeZone: env().DEFAULT_TIMEZONE, locale: intlLocale(locale) });
  const errorTitle = t("errors.fix");

  return (
    <div lang={locale} className="container-page max-w-2xl space-y-6 py-10 sm:py-14" data-testid="family-page">
      <header className="space-y-3">
        <LanguageSwitch current={locale} label={t("family.languages")} />
        <p className="label-dot">{t("family.eyebrow")}</p>
        <h1 className="font-display text-3xl text-foreground">{t("family.title", { name })}</h1>
        <p className="text-muted-foreground">{t("family.intro", { name })}</p>
      </header>

      <section aria-label={t("family.title", { name })} className={CARD} data-testid="family-status">
        {country ? (
          <p className="flex items-center gap-2 text-base text-foreground">
            <MapPin aria-hidden="true" className="size-5 text-teal-strong" />
            {t("family.country", { country })}
          </p>
        ) : null}
        <p className="flex items-center gap-2 text-lg font-semibold text-foreground" data-testid="family-last-safe">
          <CalendarCheck aria-hidden="true" className="size-5 text-teal-strong" />
          {page.lastSafeAt
            ? t("family.lastSafe", { date: date(page.lastSafeAt) })
            : page.departed
              ? t("family.noCheckinYet", { days: page.firstCheckinDay })
              : t("family.notTravelled", { name })}
        </p>
      </section>

      <section aria-labelledby="family-report-title" className={CARD}>
        <h2 id="family-report-title" className="font-heading text-xl font-semibold text-foreground">
          {t("family.report.title")}
        </h2>
        {reportOn ? (
          page.reportedAt ? (
            <p role="status" className="flex items-start gap-3 rounded-2xl border border-success/40 bg-success-soft p-5 text-base font-semibold text-foreground" data-testid="family-report-already">
              <HeartHandshake aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-success-strong" />
              {t("family.report.already", { date: date(page.reportedAt) })}
            </p>
          ) : (
            <>
              <p className="text-base text-foreground">{t("family.report.text", { name })}</p>
              <FamilyReportForm token={token} lang={locale} labels={{ message: t("family.report.message"), submit: t("family.report.submit", { name }), sending: t("family.report.sending"), errorTitle }} />
            </>
          )
        ) : null}
        <WhatsAppButton message={t("family.whatsappText", { name })} label={t("family.whatsapp")} className="min-h-12" />
      </section>

      <section aria-labelledby="family-help-title" className="space-y-3 rounded-3xl border border-teal/40 bg-teal-soft p-5 sm:p-6" data-testid="family-help-lines">
        <h2 id="family-help-title" className="flex items-center gap-2 font-heading text-lg font-semibold text-navy">
          <PhoneCall aria-hidden="true" className="size-5 text-teal-strong" />
          {t("family.help.title")}
        </h2>
        <p className="text-sm text-foreground">{t("family.help.text")}</p>
        <ul className="space-y-4 text-sm">
          {BEFORE_YOU_FLY.helpLines.map((h) => (
            <li key={h.name}>
              {/* Official names and numbers stay as published (English). */}
              <p lang="en" className="font-semibold text-foreground">
                {h.name}
              </p>
              {h.lines.map((l) => (
                <p key={l} lang="en" className="text-foreground/85">
                  {l}
                </p>
              ))}
              <a href={h.source.url} target="_blank" rel="noopener noreferrer nofollow" className="text-xs font-medium text-teal-strong underline-offset-4 hover:underline">
                {t("family.help.source", { label: h.source.label })}
                <span className="sr-only"> {t("family.help.newTab")}</span>
              </a>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="family-messages-title" className={CARD}>
        <h2 id="family-messages-title" className="font-heading text-lg font-semibold text-foreground">
          {t("family.stop.title")}
        </h2>
        <MessagesSwitch
          token={token}
          lang={locale}
          stopped={Boolean(page.messagesStoppedAt)}
          labels={{ text: t("family.stop.text"), stop: t("family.stop.submit"), stopped: t("family.stopped"), resume: t("family.resume.submit"), errorTitle }}
        />
      </section>

      <div className="space-y-2 text-sm text-muted-foreground">
        <p className="flex items-start gap-2 font-medium text-foreground">
          <LockKeyhole aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-teal-strong" />
          {t("family.private")}
        </p>
        <p>{t("family.privacy", { name, days: keepDays, graceDays: NOT_TRAVELLING_GRACE_DAYS })}</p>
      </div>
    </div>
  );
}

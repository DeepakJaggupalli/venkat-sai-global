import { Flag, Search } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";

import { publicLocaleProps } from "@/components/public/public-locale";
import { Button } from "@/components/ui/button";
import { LOCALE_LABELS } from "@/i18n/config";
import { env } from "@/lib/env";
import { cn } from "@/lib/utils";
import { getCurrentUser } from "@/modules/identity/session";
import { listReporterPartners } from "@/modules/partner-trust/queries";
import { MONEY_REPORT_KIND } from "@/modules/partner-trust/rules";
import { featureOn, requireFeature } from "@/modules/settings/feature-gate";
import { verifyStaffHref } from "@/modules/staff-check/links";
import { officeContacts, reportKeepDays } from "@/modules/staff-check/queries";

import { JsonLd } from "../news/_components/json-ld";
import { PublicHero } from "../news/_components/public-hero";
import { abs, breadcrumbJsonLd, firstParam, type PageSearchParams } from "../news/_lib/cms";
import { StaffCheckForm } from "./_components/check-form";
import { ReportPrefillProvider } from "./_components/prefill-context";
import { FraudReportForm } from "./_components/report-form";
import { SafetyAside } from "./_components/safety-aside";
import { canonicalVerifyStaffPath, getStaffCheckT, STAFF_CHECK_LOCALES } from "./_lib/i18n";
import { checkFormLabels, reportFormLabels } from "./_lib/labels";

const REPORTED_CODE = /^VSG-TKT-\d{6,9}$/;

export async function generateMetadata({ searchParams }: { searchParams: PageSearchParams }): Promise<Metadata> {
  const sp = await searchParams;
  const { t, locale } = await getStaffCheckT(sp.lang);
  return {
    title: t("meta.title"),
    description: t("meta.description"),
    alternates: {
      canonical: canonicalVerifyStaffPath(locale),
      languages: Object.fromEntries(STAFF_CHECK_LOCALES.map((code) => [code, canonicalVerifyStaffPath(code)])),
    },
    openGraph: { type: "website", title: t("meta.title"), description: t("meta.description"), url: "/verify-staff" },
  };
}

function officialDomain(): string | null {
  try {
    return new URL(env().APP_URL).hostname;
  } catch {
    return null;
  }
}

/** Outcome of a report posted without JavaScript (/verify-staff/report redirects here with ?reported= [&paid=1] or ?report_error=). */
function noScriptOutcome(reported: string | undefined, paid: string | undefined, reportError: string | undefined): { code: string | null; paid: boolean } | "invalid" | "rate_limited" | null {
  if (reported) return { code: REPORTED_CODE.test(reported) ? reported : null, paid: paid === "1" };
  return reportError === "invalid" || reportError === "rate_limited" ? reportError : null;
}

/**
 * Verify our staff (site.staff_check): check whether a phone number, email or staff ID card number belongs to our
 * team or office, read the warning signs, and report a fake job, agent or message. English, Hindi and Telugu
 * (`?lang=`); the check and report go through the staff-check module (rate limited, lookups never stored). While
 * ops.partner_trust is on, the check also confirms listed sourcing partners, `?about=partner` opens the report form
 * on "a sourcing partner asked me for money", and signed-in visitors can name a partner that submitted them.
 */
export default async function VerifyStaffPage({ searchParams }: { searchParams: PageSearchParams }) {
  await requireFeature("site.staff_check");
  const sp = await searchParams;
  const { t, tSafety, locale } = await getStaffCheckT(sp.lang);
  const [contact, keepDays, user, partnerTrust] = await Promise.all([officeContacts(), reportKeepDays(), getCurrentUser(), featureOn("ops.partner_trust")]);
  const partnerOptions = partnerTrust && user ? await listReporterPartners(user) : [];
  const initialKind = partnerTrust && firstParam(sp, "about") === "partner" ? MONEY_REPORT_KIND : null;
  const initial = noScriptOutcome(firstParam(sp, "reported"), firstParam(sp, "paid"), firstParam(sp, "report_error"));

  return (
    <div {...publicLocaleProps(locale)}>
      <JsonLd data={breadcrumbJsonLd([{ name: "Home", url: abs("/") }, { name: t("breadcrumb"), url: abs("/verify-staff") }])} />
      <PublicHero
        eyebrow={t("hero.eyebrow")}
        title={t("hero.title")}
        description={t("hero.description")}
        breadcrumbs={[{ label: t("breadcrumb") }]}
        actions={
          <>
            <Button asChild size="lg">
              <a href="#check">
                <Search aria-hidden="true" />
                {t("hero.check")}
              </a>
            </Button>
            <Button asChild size="lg" variant="outline">
              <a href="#report">
                <Flag aria-hidden="true" />
                {t("hero.report")}
              </a>
            </Button>
          </>
        }
      >
        <nav aria-label={t("language.label")} className="mt-6 flex flex-wrap items-center gap-2 text-sm">
          <span className="text-muted-foreground">{t("language.label")}:</span>
          {STAFF_CHECK_LOCALES.map((code) => (
            <Link
              key={code}
              href={verifyStaffHref(code)}
              hrefLang={code}
              lang={code}
              aria-current={code === locale ? "true" : undefined}
              className={cn(
                "rounded-full border px-3 py-1 font-medium transition-colors",
                code === locale ? "border-navy bg-navy text-white" : "border-border bg-white text-foreground hover:border-navy/40",
              )}
            >
              {LOCALE_LABELS[code].label}
            </Link>
          ))}
        </nav>
      </PublicHero>

      <div className="container-page grid gap-8 py-10 sm:py-14 lg:grid-cols-[minmax(0,1fr)_22rem] lg:items-start">
        <ReportPrefillProvider>
          <div className="min-w-0 space-y-8">
            <section id="check" aria-labelledby="check-title" className="scroll-mt-24 space-y-4 rounded-2xl border border-border bg-card p-5 sm:p-8">
              <h2 id="check-title" className="font-heading text-xl font-semibold text-foreground sm:text-2xl">
                {t("check.title")}
              </h2>
              <p className="text-base leading-7 text-muted-foreground">{t("check.intro")}</p>
              <StaffCheckForm labels={checkFormLabels(t, { partnerTrust })} />
            </section>

            <section id="report" aria-labelledby="report-title" className="scroll-mt-24 space-y-4 rounded-2xl border border-border bg-card p-5 sm:p-8">
              <h2 id="report-title" className="font-heading text-xl font-semibold text-foreground sm:text-2xl">
                {t("report.title")}
              </h2>
              <p className="text-base leading-7 text-muted-foreground">{t("report.intro")}</p>
              <FraudReportForm
                labels={reportFormLabels(t, tSafety, { keepDays, partnerTrust })}
                locale={locale}
                signedIn={Boolean(user)}
                initial={initial}
                partnerOptions={partnerOptions}
                initialKind={initialKind}
              />
            </section>
          </div>
        </ReportPrefillProvider>
        <SafetyAside t={t} tSafety={tSafety} locale={locale} contact={contact} domain={officialDomain()} />
      </div>
    </div>
  );
}

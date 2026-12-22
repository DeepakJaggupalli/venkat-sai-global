import { Building2, CalendarDays, Clock, MapPin, School, ShieldCheck } from "lucide-react";
import type { Metadata } from "next";
import { cache, type ReactNode } from "react";

import { DriveSignupForm } from "@/components/campus-drives/signup-form";
import { intlLocale } from "@/components/jobs/labels";
import { LanguageSwitch } from "@/components/public/language-switch";
import { publicLocaleProps } from "@/components/public/public-locale";
import { WhatsAppButton } from "@/components/public/requirements/contact-buttons";
import { SETTINGS } from "@/config/settings";
import { LOCALES, type Locale } from "@/i18n/config";
import type { TFunction } from "@/i18n/server";
import { sp, type SearchParams } from "@/lib/http";
import { getCampusDriveT, signupFormLabels } from "@/modules/campus-drives/i18n";
import { signupPath } from "@/modules/campus-drives/link";
import { getSignupPage, type SignupPageDrive } from "@/modules/campus-drives/queries";
import { getSetting } from "@/modules/settings";
import { requireFeature } from "@/modules/settings/feature-gate";
import { jobCategoryOptions } from "@/modules/taxonomy/queries";

import { driveSignupAction } from "./actions";

type Props = { params: Promise<{ token: string }>; searchParams: Promise<SearchParams> };

const CARD = "space-y-3 rounded-3xl border border-border bg-white p-6 sm:p-8";

/** One lookup per request for the metadata and the page. */
const loadPage = cache((token: string) => getSignupPage(token));

// A private link handed to students: never indexed, and the token is not passed on to other sites.
export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { t } = await getCampusDriveT(sp(await searchParams, "lang"));
  return { title: t("meta.title"), robots: { index: false, follow: false }, referrer: "no-referrer" };
}

function day(value: string, locale: Locale): string {
  return new Intl.DateTimeFormat(intlLocale(locale), { dateStyle: "long", timeZone: "UTC" }).format(new Date(`${value}T00:00:00Z`));
}

function Fact({ icon, term, children }: { icon: ReactNode; term: string; children: ReactNode }) {
  return (
    <div className="flex items-start gap-3">
      <span aria-hidden="true" className="mt-0.5 text-teal-strong">
        {icon}
      </span>
      <div className="min-w-0">
        <dt className="text-sm text-muted-foreground">{term}</dt>
        <dd className="text-base font-medium text-foreground">{children}</dd>
      </div>
    </div>
  );
}

/** The drive as staff typed it: date, deadline, venue, institute, employer, eligibility. */
function DriveFacts({ drive, t, locale }: { drive: SignupPageDrive; t: TFunction; locale: Locale }) {
  const venue = [drive.venue, drive.city].filter(Boolean).join(", ");
  return (
    <section aria-labelledby="drive-facts-title" className={CARD}>
      <h2 id="drive-facts-title" className="font-heading text-lg font-semibold text-foreground">
        {t("detail.title")}
      </h2>
      <dl className="grid gap-4 sm:grid-cols-2">
        <Fact icon={<CalendarDays className="size-5" />} term={t("detail.date")}>
          {drive.driveDate ? `${day(drive.driveDate, locale)}${drive.driveEndDate && drive.driveEndDate !== drive.driveDate ? ` – ${day(drive.driveEndDate, locale)}` : ""}` : t("detail.notSet")}
        </Fact>
        {drive.registrationDeadline ? (
          <Fact icon={<Clock className="size-5" />} term={t("detail.deadline")}>
            {day(drive.registrationDeadline, locale)}
          </Fact>
        ) : null}
        <Fact icon={<MapPin className="size-5" />} term={t("detail.venue")}>
          {venue || t("detail.notSet")}
          <span className="block text-sm font-normal text-muted-foreground">{t(`mode.${drive.mode}`)}</span>
        </Fact>
        {drive.institutionName ? (
          <Fact icon={<School className="size-5" />} term={t("detail.institution")}>
            {drive.institutionName}
          </Fact>
        ) : null}
        {drive.employerName ? (
          <Fact icon={<Building2 className="size-5" />} term={t("detail.employer")}>
            {drive.employerName}
          </Fact>
        ) : null}
      </dl>
      {drive.eligibility ? (
        <div>
          <h3 className="text-sm text-muted-foreground">{t("detail.eligibility")}</h3>
          <p className="whitespace-pre-line text-base text-foreground">{drive.eligibility}</p>
        </div>
      ) : null}
      {drive.description ? (
        <div>
          <h3 className="text-sm text-muted-foreground">{t("detail.about")}</h3>
          <p className="whitespace-pre-line text-base text-foreground">{drive.description}</p>
        </div>
      ) : null}
    </section>
  );
}

/**
 * /drive/<signed token> (site.campus_drive_signup): students sign up for a campus drive without an account, in
 * English, Hindi or Telugu (?lang=). Adults only: without "18 or older" nothing is stored. A forged, old, stopped or
 * closed link shows a plain "closed" page, never an error.
 */
export default async function DriveSignupPage({ params, searchParams }: Props) {
  await requireFeature("ops.campus_drives", "site.campus_drive_signup");
  const [{ token }, query] = await Promise.all([params, searchParams]);
  const { t, locale } = await getCampusDriveT(sp(query, "lang"));
  const page = await loadPage(token);
  const switcher = <LanguageSwitch path={signupPath(token)} locale={locale} locales={LOCALES} label={t("languageSwitch")} />;

  if (page.state !== "open") {
    const [title, text] =
      page.state === "full" ? [t("closed.fullTitle"), t("closed.fullText")] : page.state === "closed" ? [t("closed.signupsTitle"), t("closed.signupsText")] : [t("closed.title"), t("closed.text")];
    return (
      <div {...publicLocaleProps(locale)}>
        <div className="container-page max-w-2xl space-y-6 py-10 sm:py-14">
          {switcher}
          <div role="status" className={CARD} data-testid="drive-link-closed">
            <h1 className="font-heading text-2xl font-bold text-foreground">{title}</h1>
            <p className="text-base text-foreground">{text}</p>
            <WhatsAppButton label={t("closed.whatsapp")} />
          </div>
        </div>
      </div>
    );
  }

  const [noFeeSetting, trades] = await Promise.all([getSetting("social.no_fee_line"), jobCategoryOptions()]);
  const noFeeLine = noFeeSetting.trim() || SETTINGS["social.no_fee_line"].default;

  return (
    <div {...publicLocaleProps(locale)}>
      <div className="container-page space-y-8 py-10 sm:py-14">
        <header className="space-y-4">
          {switcher}
          <p className="text-sm font-semibold uppercase tracking-wide text-teal-strong">{t("hero.eyebrow")}</p>
          <h1 className="font-display text-3xl font-extrabold tracking-tight text-foreground sm:text-4xl">{page.drive.title}</h1>
          <p className="text-base text-muted-foreground">{t("hero.by")}</p>
        </header>

        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_24rem]">
          <div className="min-w-0 space-y-6">
            <DriveFacts drive={page.drive} t={t} locale={locale} />
            <DriveSignupForm action={driveSignupAction} token={token} labels={signupFormLabels(t)} locale={locale} trades={trades} />
          </div>
          <aside className="space-y-4 lg:sticky lg:top-24 lg:self-start" aria-label={t("detail.title")}>
            <div className="space-y-2 rounded-3xl border border-border bg-white p-6" data-testid="drive-no-fee">
              <p className="flex items-start gap-2 text-base font-medium text-foreground">
                <ShieldCheck aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-teal-strong" />
                <span>{locale === "en" ? noFeeLine : t("fee.line")}</span>
              </p>
              {locale === "en" ? null : (
                <p lang="en" className="text-sm text-muted-foreground">
                  {noFeeLine}
                </p>
              )}
              <p className="text-sm text-muted-foreground">{t("fee.noPromise")}</p>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}

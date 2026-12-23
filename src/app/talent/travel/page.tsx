import { Plane } from "lucide-react";
import type { Metadata } from "next";

import { ScannerProvider } from "@/components/doc-scanner/scanner-context";
import { HelpNumbers } from "@/components/help-requests/help-numbers";
import { getOfficeContact } from "@/components/help-requests/office-contact";
import { helpWhatsappMessage, workerHelpLabels } from "@/components/help-requests/worker-labels";
import { intlLocale } from "@/components/jobs/labels";
import { Callout } from "@/components/shared/callout";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { getLocale, getT } from "@/i18n/server";
import { env } from "@/lib/env";
import { formatDate } from "@/lib/format";
import { helpContactsFor } from "@/modules/help-requests/help-lines";
import { featureOn, requireFeature } from "@/modules/settings/feature-gate";
import { todayInZone } from "@/modules/training/rules";
import { getTravelOverview } from "@/modules/travel-documents/queries";
import { needsWorker } from "@/modules/travel-documents/rules";
import { scannerFor } from "@/modules/doc-scanner/config";
import { TRAVEL_SOURCES_REVIEWED_ON } from "@/modules/travel-documents/sources";

import { requireOnboardedCandidate } from "../_lib/guard";
import { CvTravelCard } from "./_components/cv-travel-card";
import { MobilisationCard } from "./_components/mobilisation-card";
import { OfficialLinks } from "./_components/official-links";
import { ProfileDocumentsCard } from "./_components/profile-documents-card";
import { WorkerWelfareCard } from "@/components/talent/worker-welfare/worker-welfare-card";
import { WorkerTravelSteps } from "@/components/talent/travel-steps/worker-step-card";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("worker-travel");
  return { title: t("page.title") };
}

/**
 * People Portal "Travel documents": for each open mobilisation of the signed-in adult worker, every candidate-visible
 * checklist item (also what Venkat Sai or the employer arranges) with progress, uploads through the existing checklist
 * dialog, official links and the travel facts; for website CVs at Selected to Ticket (verified phone only), the visa
 * file and an in-page uploader on the signed upload route. Reached from the home card and the application page; no
 * menu item. Minors see an explanation only (CONVENTIONS 15.6).
 */
export default async function TalentTravelPage() {
  await requireFeature("ops.travel_documents");
  const session = await requireOnboardedCandidate();
  const { user, candidate, gate } = session;
  const [t, locale] = await Promise.all([getT("worker-travel"), getLocale()]);
  const header = <PageHeader title={t("page.title")} description={t("page.description")} />;

  if (gate.minor) {
    return (
      <div className="space-y-6">
        {header}
        <Callout tone="info">
          <span data-testid="travel-minor">{t("page.minor")}</span>
        </Callout>
      </div>
    );
  }

  const [uploadOn, statusOn, beforeYouFlyOn] = await Promise.all([featureOn("site.quick_apply"), featureOn("site.cv_status"), featureOn("site.before_you_fly")]);
  const [overview, tJobs, tProfile, tDash, tHelp, office] = await Promise.all([
    getTravelOverview(session, { uploadTokens: uploadOn }),
    getT("talent-jobs"),
    getT("talent-profile"),
    getT("talent-dashboard"),
    getT("worker-help"),
    getOfficeContact(),
  ]);
  const timeZone = user.timezone ?? env().DEFAULT_TIMEZONE;
  const loc = intlLocale(locale);
  const today = todayInZone(timeZone);
  const formatIsoDate = (iso: string) => formatDate(iso, { timeZone: "UTC", locale: loc });
  const formatDay = (d: Date) => formatDate(d, { timeZone, locale: loc });
  const verifyPhone = overview.phoneVerified ? null : (
    <Callout tone="info" action={{ label: t("page.verifyPhoneLink"), href: "/account#contact" }}>
      <span data-testid="travel-verify-phone">{t("page.verifyPhone")}</span>
    </Callout>
  );

  if (!overview.mobilisations.length && !overview.cvs.length) {
    return (
      <div className="space-y-6">
        {header}
        <EmptyState icon={<Plane />} title={t("page.emptyTitle")} description={t("page.emptyText")} primaryAction={{ label: t("page.emptyApplications"), href: "/talent/applications" }} />
        {verifyPhone}
        <p className="text-sm text-muted-foreground">{t("page.neverPay")}</p>
      </div>
    );
  }

  const helpLabels = workerHelpLabels(tHelp, { phoneLast4: null }).numbers;
  // The document scanner for the CV upload links and the checklist uploads (null while files.doc_scanner or talent.doc_scanner is off).
  const scanner =
    overview.cvs.some((cv) => cv.uploadToken) || overview.mobilisations.some((j) => j.mobilisation.checklist.some(needsWorker)) ? await scannerFor("talent", locale) : null;
  const destination = overview.mobilisations[0]?.destinationCountryCode ?? overview.cvs[0]?.countryCode ?? null;

  return (
    <div className="space-y-6">
      {header}
      <div className="grid items-start gap-6 xl:grid-cols-3">
        <div className="min-w-0 space-y-6 xl:col-span-2">
          <ScannerProvider config={scanner}>
            {overview.mobilisations.map((journey) => (
              <MobilisationCard
                key={journey.mobilisation.id}
                journey={journey}
                passportExpiry={candidate.passportExpiry}
                today={today}
                locale={locale}
                t={t}
                tJobs={tJobs}
                formatIsoDate={formatIsoDate}
              />
            ))}
          </ScannerProvider>
          {overview.cvs.map((cv) => (
            <CvTravelCard
              scanner={scanner}
              key={cv.id}
              cv={cv}
              profilePassportExpiry={candidate.passportExpiry}
              today={today}
              showStatusLink={statusOn}
              contact={{ whatsappE164: office.whatsapp.e164, whatsappLabel: helpLabels.whatsapp, opensLabel: helpLabels.opensWhatsApp }}
              t={t}
              tDash={tDash}
              formatDate={formatDay}
              formatIsoDate={formatIsoDate}
            />
          ))}
          <WorkerTravelSteps cvs={overview.cvs} formatIsoDate={formatIsoDate} formatDay={formatDay} />
          {verifyPhone}
        </div>
        <aside className="min-w-0 space-y-6">
          <ProfileDocumentsCard documents={overview.profileDocuments} today={today} t={t} tProfile={tProfile} formatIsoDate={formatIsoDate} />
          <WorkerWelfareCard cvs={overview.cvs} mobilisations={overview.mobilisations.map((j) => j.mobilisation)} today={today} formatIsoDate={formatIsoDate} />
          <HelpNumbers contacts={helpContactsFor(destination)} labels={helpLabels} office={office} whatsappMessage={helpWhatsappMessage(tHelp, null)} />
          <OfficialLinks t={t} beforeYouFly={beforeYouFlyOn} checkedOn={formatIsoDate(TRAVEL_SOURCES_REVIEWED_ON)} />
        </aside>
      </div>
    </div>
  );
}

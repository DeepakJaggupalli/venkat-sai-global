import { FileCheck2 } from "lucide-react";
import type { Metadata } from "next";

import { DocumentRequestView } from "@/components/document-requests/request-view";
import { intlLocale } from "@/components/jobs/labels";
import { Callout } from "@/components/shared/callout";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { getLocale, getT } from "@/i18n/server";
import { env } from "@/lib/env";
import { formatDate } from "@/lib/format";
import { listRequestsForPortal } from "@/modules/document-requests/queries";
import { PORTAL_UPLOAD_PATH } from "@/modules/document-requests/rules";
import { scannerFor } from "@/modules/doc-scanner/config";
import { requireFeature } from "@/modules/settings/feature-gate";

import { requireOnboardedCandidate } from "../_lib/guard";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getT("worker-documents");
  return { title: t("portal.title") };
}

/**
 * People Portal "Documents we asked for": the open requests of the signed-in adult (their profile, and website CVs
 * with their verified phone), each with its items, statuses, reasons and the uploader. Reached from the home card and
 * the notifications; no menu item. Minors see an explanation only (CONVENTIONS 15.6).
 */
export default async function TalentDocumentRequestsPage() {
  await requireFeature("ops.document_requests");
  const session = await requireOnboardedCandidate();
  const [t, tTravel, locale] = await Promise.all([getT("worker-documents"), getT("worker-travel"), getLocale()]);
  const header = <PageHeader title={t("portal.title")} description={t("portal.description")} />;

  if (session.gate.minor) {
    return (
      <div className="space-y-6">
        {header}
        <Callout tone="info">
          <span data-testid="document-requests-minor">{t("portal.minor")}</span>
        </Callout>
      </div>
    );
  }

  const views = await listRequestsForPortal(session);
  const scanner = views.length ? await scannerFor("talent", locale) : null;
  const phoneVerified = Boolean(session.user.phone && session.user.phoneVerifiedAt);
  const verifyPhone = phoneVerified ? null : (
    <Callout tone="info" action={{ label: t("portal.verifyPhoneLink"), href: "/account#contact" }}>
      <span data-testid="document-requests-verify-phone">{t("portal.verifyPhone")}</span>
    </Callout>
  );
  // The page says "India time" next to the date.
  const timeZone = env().DEFAULT_TIMEZONE;

  return (
    <div className="space-y-6">
      {header}
      {views.length ? (
        views.map((view) => (
          <SectionCard key={view.requestId} title={view.cvCode ? t("portal.cvRef", { code: view.cvCode }) : t("portal.reference", { code: view.code })} icon={<FileCheck2 />}>
            <DocumentRequestView
              view={view}
              t={t}
              tTravel={tTravel}
              headingLevel="h3"
              expiresText={formatDate(view.expiresAt, { timeZone, locale: intlLocale(locale) })}
              upload={{ endpoint: PORTAL_UPLOAD_PATH, fields: { requestId: view.requestId }, scanner }}
            />
          </SectionCard>
        ))
      ) : (
        <EmptyState icon={<FileCheck2 />} title={t("portal.emptyTitle")} description={t("portal.emptyText")} />
      )}
      {verifyPhone}
    </div>
  );
}

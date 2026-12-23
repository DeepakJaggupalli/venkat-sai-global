import { CheckCircle2, Circle, FileText } from "lucide-react";
import Link from "next/link";

import { DocumentUploader } from "@/components/documents/document-uploader";
import { OfficeWhatsAppLink } from "@/components/help-requests/help-numbers";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import type { TFunction } from "@/i18n/server";
import type { ScannerConfig } from "@/modules/doc-scanner/types";
import { CV_DOCUMENT_ACCEPT, CV_DOCUMENT_MAX_BYTES } from "@/modules/operations/cv-submission-schemas";
import { cvKindName, cvKindOptions, uploaderLabels } from "@/modules/travel-documents/labels";
import { cvTravelFile } from "@/modules/travel-documents/rules";
import type { TravelCv } from "@/modules/travel-documents/types";

import { passportCheck } from "../_lib/passport";
import { PassportNotice } from "./passport-notice";

export type CvCardContact = { whatsappE164: string; whatsappLabel: string; opensLabel: string };

/**
 * A website CV at Selected, Medical, Visa or Ticket (linked by the verified phone number): the CV stage, the visa
 * file (passport pages and photo needed; certificates and licences when the worker has them) worked out from the
 * kinds already received, the passport check, and the in-page uploader on the signed upload route. Kinds and dates
 * only: no file or file name is shown. Without a token (upload switched off) the worker sends documents on WhatsApp.
 */
export function CvTravelCard({
  cv,
  profilePassportExpiry,
  today,
  showStatusLink,
  contact,
  t,
  tDash,
  formatDate,
  formatIsoDate,
  scanner = null,
}: {
  cv: TravelCv;
  /** Used when the CV form had no expiry date. */
  profilePassportExpiry: string | null;
  today: string;
  /** /status is switched on. */
  showStatusLink: boolean;
  contact: CvCardContact;
  /** worker-travel */
  t: TFunction;
  /** talent-dashboard (CV stage words). */
  tDash: TFunction;
  formatDate: (d: Date) => string;
  formatIsoDate: (iso: string) => string;
  /** The document scanner for the uploader (null while switched off). */
  scanner?: ScannerConfig | null;
}) {
  const file = cvTravelFile(cv.documents);
  const missing = file.required.filter((r) => !r.received).map((r) => r.kind);
  const expiry = cv.passportExpiry ?? profilePassportExpiry;
  return (
    <div data-testid={`travel-cv-${cv.code}`}>
      <SectionCard
        icon={<FileText aria-hidden="true" />}
        title={t("cv.title", { code: cv.code, trade: cv.trade })}
        description={cv.requirementTitle ? t("cv.for", { title: cv.requirementTitle }) : undefined}
        action={
          <StatusBadge tone="brand" srPrefix={t("cv.stage")}>
            {tDash(`home.stage.${cv.status}`)}
          </StatusBadge>
        }
      >
        <div className="space-y-5">
          <section aria-labelledby={`travel-cv-file-${cv.id}`} className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 id={`travel-cv-file-${cv.id}`} className="font-heading text-base font-semibold text-foreground">
                {t("cv.fileTitle")}
              </h3>
              <span data-testid="travel-cv-progress" className="inline-flex">
                <StatusBadge tone={file.complete ? "success" : "warning"} size="sm">
                  {t("cv.fileProgress", { done: file.done, total: file.total })}
                </StatusBadge>
              </span>
            </div>
            <ul className="divide-y rounded-lg border text-sm">
              {file.required.map((r) => (
                <li key={r.kind} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3" data-testid={`travel-cv-kind-${r.kind}`}>
                  <span className="flex items-center gap-2 font-medium text-foreground">
                    {r.receivedAt ? <CheckCircle2 aria-hidden="true" className="size-4 shrink-0 text-success-strong" /> : <Circle aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />}
                    {cvKindName(t, r.kind)}
                  </span>
                  <span className={r.receivedAt ? "text-success-strong" : "font-medium text-warning-strong"}>{r.receivedAt ? t("cv.received", { date: formatDate(r.receivedAt) }) : t("cv.needed")}</span>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby={`travel-cv-helpful-${cv.id}`} className="space-y-2">
            <h3 id={`travel-cv-helpful-${cv.id}`} className="text-sm font-semibold text-foreground">
              {t("cv.helpfulTitle")}
            </h3>
            <ul className="space-y-1 text-sm">
              {file.helpful.map((h) => (
                <li key={h.kind} className="flex flex-wrap justify-between gap-2">
                  <span className="text-foreground">{cvKindName(t, h.kind)}</span>
                  <span className="text-muted-foreground">{h.count ? t("cv.helpful", { count: h.count }) : t("cv.helpfulNone")}</span>
                </li>
              ))}
            </ul>
          </section>

          <PassportNotice check={passportCheck({ expiry, travelDate: null, today })} expiry={expiry} formatIsoDate={formatIsoDate} t={t} testId="travel-cv-passport-check" />

          <p className="text-sm text-muted-foreground">{t("cv.steps")}</p>

          <section aria-labelledby={`travel-cv-upload-${cv.id}`} className="space-y-3 rounded-lg border bg-surface-subtle p-4">
            <h3 id={`travel-cv-upload-${cv.id}`} className="font-heading text-base font-semibold text-foreground">
              {t("cv.uploadTitle")}
            </h3>
            {cv.uploadToken ? (
              <DocumentUploader
                endpoint="/send-cv/documents/upload"
                fields={{ token: cv.uploadToken }}
                scanner={scanner}
                kinds={cvKindOptions(t, { first: missing })}
                maxBytes={CV_DOCUMENT_MAX_BYTES}
                accept={CV_DOCUMENT_ACCEPT}
                typesLabel={t("upload.types")}
                labels={uploaderLabels(t)}
                refreshOnUpload
              />
            ) : (
              <div className="space-y-3">
                <p className="text-sm text-foreground">{t("cv.uploadOff")}</p>
                <OfficeWhatsAppLink e164={contact.whatsappE164} message={t("cv.whatsappMessage", { code: cv.code })} label={contact.whatsappLabel} opensLabel={contact.opensLabel} />
              </div>
            )}
          </section>

          {showStatusLink ? (
            <Link href="/status" className="inline-flex text-sm font-medium text-teal-strong underline underline-offset-2">
              {t("cv.statusPage")}
            </Link>
          ) : null}
        </div>
      </SectionCard>
    </div>
  );
}

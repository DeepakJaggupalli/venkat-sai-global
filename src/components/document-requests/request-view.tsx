import { CheckCircle2, CircleDashed, Clock3, MinusCircle, RotateCcw } from "lucide-react";
import type { ReactNode } from "react";

import { DocumentUploader } from "@/components/documents/document-uploader";
import { StatusBadge } from "@/components/shared/status-badge";
import type { Tone } from "@/components/shared/tones";
import type { DocumentRequestItemStatus } from "@/db/schema/document-requests";
import type { TFunction } from "@/i18n/server";
import { itemName } from "@/modules/document-requests/i18n";
import type { PersonRequestView } from "@/modules/document-requests/queries";
import type { ScannerConfig } from "@/modules/doc-scanner/types";
import { canUploadItem, itemCounts, UPLOAD_ACCEPT, UPLOAD_MAX_BYTES } from "@/modules/document-requests/rules";
import { CV_DOCUMENT_KIND_HINTS } from "@/modules/operations/cv-submission-schemas";
import { uploaderLabels } from "@/modules/travel-documents/labels";

import { DocumentsTrustNote } from "./trust-note";

const STATUS: Record<DocumentRequestItemStatus, { tone: Tone; icon: ReactNode }> = {
  needed: { tone: "warning", icon: <CircleDashed aria-hidden="true" /> },
  uploaded: { tone: "info", icon: <Clock3 aria-hidden="true" /> },
  accepted: { tone: "success", icon: <CheckCircle2 aria-hidden="true" /> },
  ask_again: { tone: "danger", icon: <RotateCcw aria-hidden="true" /> },
  not_needed: { tone: "neutral", icon: <MinusCircle aria-hidden="true" /> },
};

/** Asked again first, then still needed, then those waiting for review (a new file replaces one nobody checked yet). */
const UPLOAD_ORDER: Record<DocumentRequestItemStatus, number> = { ask_again: 0, needed: 1, uploaded: 2, accepted: 3, not_needed: 3 };

/**
 * The person's view of one request (the signed link page and the People Portal page): the note from the team, every
 * item with its status in words and an icon, the reason when a document is asked again, the expiry, and one upload
 * at a time for the items still open. Never shows file names, previews or anything staff wrote for themselves.
 */
export function DocumentRequestView({
  view,
  t,
  tTravel,
  expiresText,
  upload,
  headingLevel = "h2",
}: {
  view: PersonRequestView;
  /** worker-documents, in the page language. */
  t: TFunction;
  /** worker-travel (document names and the uploader), in the page language. */
  tTravel: TFunction;
  expiresText: string;
  /** The upload route and its fields; null when the page is read-only (closed request). */
  upload: { endpoint: string; fields: Record<string, string>; scanner?: ScannerConfig | null } | null;
  headingLevel?: "h2" | "h3";
}) {
  const Heading = headingLevel;
  const counts = itemCounts(view.items);
  const open = view.status === "open";
  const uploadable = open ? [...view.items].filter((i) => canUploadItem(i.status)).sort((a, b) => UPLOAD_ORDER[a.status] - UPLOAD_ORDER[b.status]) : [];
  const labels = { ...uploaderLabels(tTravel), kind: t("upload.pick"), expired: t("errors.linkExpired") };

  return (
    <div className="space-y-5" data-testid="document-request-view">
      {view.note ? (
        <div className="space-y-1 rounded-2xl border border-teal/40 bg-teal-soft p-4">
          <p className="text-sm font-semibold text-navy">{t("page.noteFromUs")}</p>
          <p className="text-base whitespace-pre-line text-foreground" data-testid="document-request-note">
            {view.note}
          </p>
        </div>
      ) : null}

      <section aria-labelledby={`drq-list-${view.requestId}`} className="space-y-3">
        <Heading id={`drq-list-${view.requestId}`} className="font-heading text-lg font-semibold text-foreground">
          {t("page.listTitle")}
        </Heading>
        <ul className="divide-y divide-border rounded-2xl border border-border bg-white" data-testid="document-request-items">
          {view.items.map((item) => {
            const hint = item.kind in CV_DOCUMENT_KIND_HINTS && item.status !== "accepted" && item.status !== "not_needed" ? tTravel(`cvDoc.${item.kind}.hint`) : null;
            return (
              <li key={item.id} className="flex flex-col gap-2 p-4 sm:flex-row sm:items-start sm:justify-between" data-testid="document-request-item" data-status={item.status}>
                <div className="min-w-0 space-y-1">
                  <p className="font-medium break-words text-foreground">{itemName(tTravel, item)}</p>
                  {hint ? <p className="text-sm text-muted-foreground">{hint}</p> : null}
                  {item.status === "ask_again" && item.reason ? (
                    <p className="text-sm font-medium text-danger-strong" data-testid="document-request-reason">
                      {t("item.reason", { reason: item.reason })}
                    </p>
                  ) : null}
                </div>
                <StatusBadge tone={STATUS[item.status].tone} icon={STATUS[item.status].icon}>
                  {t(`item.status.${item.status}`)}
                </StatusBadge>
              </li>
            );
          })}
        </ul>
        <p className="text-sm text-muted-foreground">{t("page.expires", { date: expiresText })}</p>
      </section>

      {uploadable.length > 0 && counts.toSend > 0 && upload ? (
        <section aria-labelledby={`drq-upload-${view.requestId}`} className="space-y-3 rounded-2xl border border-border bg-white p-4 sm:p-5">
          <Heading id={`drq-upload-${view.requestId}`} className="font-heading text-lg font-semibold text-foreground">
            {t("page.uploadTitle")}
          </Heading>
          {/* The uploader keeps the document picked last. Starting it again whenever the items change selects the
              first one still to send, so the next file never silently replaces the one just sent. */}
          <DocumentUploader
            key={uploadable.map((i) => `${i.id}:${i.status}`).join("|")}
            endpoint={upload.endpoint}
            fields={upload.fields}
            scanner={upload.scanner}
            kinds={uploadable.map((i) => ({ value: i.id, label: itemName(tTravel, i) }))}
            maxBytes={UPLOAD_MAX_BYTES}
            accept={UPLOAD_ACCEPT}
            typesLabel={tTravel("upload.types")}
            labels={labels}
            refreshOnUpload
          />
        </section>
      ) : counts.toSend === 0 && counts.waitingReview > 0 ? (
        <p role="status" className="flex items-start gap-2 rounded-2xl border border-info/40 bg-info-soft p-4 text-base text-foreground" data-testid="document-request-checking">
          <Clock3 aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-info" />
          <span>
            <span className="block font-semibold">{t("page.checking.title")}</span>
            {t("page.checking.text")}
          </span>
        </p>
      ) : counts.toSend === 0 ? (
        <p role="status" className="flex items-start gap-2 rounded-2xl border border-success/40 bg-success-soft p-4 text-base text-foreground" data-testid="document-request-done">
          <CheckCircle2 aria-hidden="true" className="mt-0.5 size-5 shrink-0 text-success-strong" />
          <span>
            <span className="block font-semibold">{t("page.allDone.title")}</span>
            {t("page.allDone.text")}
          </span>
        </p>
      ) : null}

      <DocumentsTrustNote t={t} />
    </div>
  );
}

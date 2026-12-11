import { ExternalLink, ShieldAlert } from "lucide-react";
import type { ReactNode } from "react";

import { DateText } from "@/components/shared/date-text";
import { StatusBadge } from "@/components/shared/status-badge";
import type { DocumentRequestItemKind, DocumentRequestStatus } from "@/db/schema/document-requests";
import type { StaffRequestItem } from "@/modules/document-requests/queries";
import { ITEM_STATUS_LABELS, ITEM_STATUS_TONES } from "@/modules/document-requests/rules";
import { CV_DOCUMENT_KIND_LABELS } from "@/modules/operations/cv-submission-schemas";

/** "Certificate: ITI welder certificate" (admin, English). */
export function staffItemName(item: { kind: DocumentRequestItemKind; title: string | null }): string {
  const kind = CV_DOCUMENT_KIND_LABELS[item.kind];
  return item.title ? `${kind}: ${item.title}` : kind;
}

/**
 * The items of a request for staff: status, upload time and count, the reason given to the person, the file (only
 * for staff who may open it, after the malware scan; the files route logs every open) and the review buttons passed
 * in by the page (`actions`).
 */
export function RequestItems({
  items,
  state,
  canOpenFiles,
  timeZone,
  actions,
}: {
  items: StaffRequestItem[];
  /** The viewer's time zone. */
  timeZone: string;
  state: DocumentRequestStatus;
  canOpenFiles: boolean;
  actions?: (item: StaffRequestItem, ctx: { canAccept: boolean; canAskAgain: boolean; canDrop: boolean }) => ReactNode;
}) {
  return (
    <ul className="divide-y divide-border rounded-lg border border-border" data-testid="drq-items">
      {items.map((item) => {
        const waiting = item.status === "uploaded" && Boolean(item.file);
        const flags = {
          canAccept: waiting && Boolean(item.file?.url),
          canAskAgain: waiting && canOpenFiles && state === "open",
          canDrop: item.status === "needed" || item.status === "ask_again" || item.status === "uploaded",
        };
        return (
          <li key={item.id} className="space-y-2 p-3 text-sm" data-testid="drq-item" data-status={item.status}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0 space-y-0.5">
                <p className="font-medium break-words text-foreground">{staffItemName(item)}</p>
                <p className="text-muted-foreground">
                  {item.uploadedAt ? (
                    <>
                      Sent <DateText value={item.uploadedAt} mode="datetime" timeZone={timeZone} />
                      {item.uploadCount > 1 ? ` · ${item.uploadCount} uploads` : ""}
                    </>
                  ) : item.uploadCount ? (
                    `${item.uploadCount} upload${item.uploadCount === 1 ? "" : "s"} so far`
                  ) : (
                    "Nothing sent yet"
                  )}
                  {item.reviewedAt && item.status !== "uploaded" ? (
                    <>
                      {" "}
                      · reviewed <DateText value={item.reviewedAt} timeZone={timeZone} />
                      {item.reviewedByName ? ` by ${item.reviewedByName}` : ""}
                    </>
                  ) : null}
                </p>
              </div>
              <StatusBadge size="sm" tone={ITEM_STATUS_TONES[item.status]}>
                {ITEM_STATUS_LABELS[item.status]}
              </StatusBadge>
            </div>
            {item.status === "ask_again" && item.askAgainReason ? <p className="text-foreground">Reason given: {item.askAgainReason}</p> : null}
            {waiting && item.file ? (
              item.file.url ? (
                <a href={item.file.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-medium text-teal-strong underline underline-offset-4" data-testid="drq-file">
                  <ExternalLink aria-hidden="true" className="size-4" />
                  Open the file<span className="sr-only">: {staffItemName(item)}</span> (opening is logged)
                </a>
              ) : item.file.blocked ? (
                <p className="flex items-center gap-1 text-warning-strong">
                  <ShieldAlert aria-hidden="true" className="size-4" />
                  Waiting for the security check, or it did not pass. It cannot be opened or accepted yet.
                </p>
              ) : (
                <p className="text-muted-foreground">You need permission to open documents to review this file.</p>
              )
            ) : null}
            {actions ? actions(item, flags) : null}
          </li>
        );
      })}
    </ul>
  );
}

import Link from "next/link";
import type { ReactNode } from "react";

import { ActionButton } from "@/components/admin/action-button";
import { ActionDialog } from "@/components/admin/action-dialog";
import { ActionForm } from "@/components/admin/action-form";
import { FileUpload } from "@/components/files";
import { EmptyState } from "@/components/shared/empty-state";
import { RelativeTime } from "@/components/shared/relative-time";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import {
  clearShortlistCvCopyAction,
  confirmShortlistConsentFormAction,
  removeShortlistItemAction,
  setShortlistCvCopyFormAction,
  updateShortlistItemFormAction,
} from "@/modules/employer-shortlists/actions";
import { CONSENT_METHOD_LABELS, CONSENT_METHOD_VALUES, DECISION_LABELS, DECISION_TONE, NO_CONTACT_HINT, SHORTLIST_LIMITS } from "@/modules/employer-shortlists/constants";
import type { ShortlistItemDetail } from "@/modules/employer-shortlists/queries";

const CV_COPY_HINT = "PDF, JPG, PNG or WebP, up to 4 MB. With full details the employer gets this copy in place of the Venkat Sai resume or the 'CV on request' note.";

/** What the full-detail CV pack holds when there is no CV copy (as the pack builds it). */
const CV_FALLBACK_TEXT = {
  resume: "None. With full details the employer gets the Venkat Sai resume of this CV, without contact details.",
  note: "None. With full details the employer gets a note that the CV is available on request. Upload a copy to send a CV.",
} as const satisfies Record<ShortlistItemDetail["cvFallback"], string>;

const SCAN_LABELS = { ok: "Ready", pending: "Being checked", failed: "Blocked by the virus check" } as const;
const SCAN_TONE = { ok: "success", pending: "info", failed: "danger" } as const;

type Props = {
  items: ShortlistItemDetail[];
  requirementId: string;
  shortlistId: string;
  /** recruitment.manage, and the requirement is not closed. */
  canEdit: boolean;
  /** recruitment.manage: download the employer's PDF of each person (watermarked, logged) to check it. */
  canDownload: boolean;
};

/** The people on a shortlist, in employer order: their card texts, the agreement, the CV copy and the employer's answer. */
export function ShortlistItems({ items, requirementId, shortlistId, canEdit, canDownload }: Props) {
  if (!items.length) {
    return <EmptyState size="sm" title="No people yet" description={canEdit ? "Add people from the CV matches or the CV search below." : "Staff who manage recruitment add people here."} />;
  }
  return (
    <ol className="divide-y divide-border" data-testid="shortlist-items">
      {items.map((item) => (
        <ItemRow key={item.id} item={item} canEdit={canEdit} pdfHref={canDownload ? `/admin/requirements/${requirementId}/shortlists/${shortlistId}/pack/${item.number}` : null} />
      ))}
    </ol>
  );
}

function ItemRow({ item, canEdit, pdfHref }: { item: ShortlistItemDetail; canEdit: boolean; pdfHref: string | null }) {
  const label = `Candidate ${item.number}`;
  const profileHref = item.kind === "profile" ? `/admin/candidates/${item.personId}` : `/admin/cv-submissions/${item.personId}`;
  return (
    <li className="space-y-3 py-4 first:pt-0 last:pb-0" data-testid={`shortlist-item-${item.number}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0 space-y-0.5">
          <p className="font-medium text-foreground">
            {label} ·{" "}
            <Link href={profileHref} className="text-teal-strong underline underline-offset-4">
              {item.name}
            </Link>
          </p>
          <p className="text-xs text-muted-foreground">
            {item.kind === "profile" ? "Candidate profile" : `CV ${item.code ?? ""}`.trim()} · {item.trade}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {item.hidden ? (
            <StatusBadge size="sm" tone="danger">
              Hidden from the employer
            </StatusBadge>
          ) : null}
          {item.consent ? (
            <StatusBadge size="sm" tone="success">
              Agreed: {CONSENT_METHOD_LABELS[item.consent.method]}
            </StatusBadge>
          ) : (
            <StatusBadge size="sm" tone="warning">
              Agreement not confirmed
            </StatusBadge>
          )}
          {item.decision ? (
            <StatusBadge size="sm" tone={DECISION_TONE[item.decision]} srPrefix="Employer answer:">
              {DECISION_LABELS[item.decision]}
            </StatusBadge>
          ) : null}
        </div>
      </div>

      {item.hidden ? <p className="text-sm text-muted-foreground">The profile was erased or closed, or the person is under 18, so the employer does not see this card. Remove the person.</p> : null}

      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-2">
        <Detail term="Experience (employer sees)">{item.experienceSummary || "Not written"}</Detail>
        <Detail term="Your assessment (employer sees)">{item.assessmentNote || "Not written"}</Detail>
        <Detail term="Certificates in the CV pack">{item.includeDocuments ? "Included" : "Not included"}</Detail>
        <Detail term="CV copy">
          {item.cvCopy ? (
            <span className="inline-flex flex-wrap items-center gap-2">
              {item.cvCopy.url ? (
                <a href={item.cvCopy.url} className="text-teal-strong underline underline-offset-4" target="_blank" rel="noopener noreferrer">
                  {item.cvCopy.name}
                </a>
              ) : (
                item.cvCopy.name
              )}
              <StatusBadge size="sm" tone={SCAN_TONE[item.cvCopy.scan]}>
                {SCAN_LABELS[item.cvCopy.scan]}
              </StatusBadge>
            </span>
          ) : (
            CV_FALLBACK_TEXT[item.cvFallback]
          )}
        </Detail>
        {item.consent ? (
          <Detail term="Agreement recorded">
            <RelativeTime value={item.consent.at} />
            {item.consent.byName ? ` by ${item.consent.byName}` : null}
          </Detail>
        ) : null}
        {item.decision ? (
          <Detail term="Employer's note">
            {item.employerNote || "No note"}
            {item.decidedAt ? (
              <span className="text-muted-foreground">
                {" "}
                (<RelativeTime value={item.decidedAt} />)
              </span>
            ) : null}
          </Detail>
        ) : null}
      </dl>

      {canEdit || pdfHref ? (
        <div className="flex flex-wrap items-center gap-2">
          {canEdit ? <EditCard item={item} label={label} /> : null}
          {canEdit && !item.consent ? <ConfirmAgreement item={item} label={label} /> : null}
          {canEdit ? <CvCopyDialog item={item} label={label} /> : null}
          {canEdit && item.cvCopy ? (
            <ActionButton action={clearShortlistCvCopyAction.bind(null, { id: item.id })} variant="ghost" size="sm" testId={`shortlist-cv-clear-${item.number}`}>
              Remove CV copy<span className="sr-only"> of {label}</span>
            </ActionButton>
          ) : null}
          {pdfHref ? (
            <Button asChild size="sm" variant="ghost">
              <a href={pdfHref} data-testid={`shortlist-staff-pdf-${item.number}`}>
                Download PDF<span className="sr-only"> of {label}</span>
              </a>
            </Button>
          ) : null}
          {canEdit ? (
            <ActionButton
              action={removeShortlistItemAction.bind(null, { id: item.id })}
              variant="ghost"
              size="sm"
              testId={`shortlist-remove-${item.number}`}
              confirm={{
                title: `Remove ${label}?`,
                description: "The employer stops seeing this card at once. The number is not given to anyone else on this shortlist.",
                confirmLabel: "Remove",
                destructive: true,
              }}
            >
              Remove<span className="sr-only"> {label}</span>
            </ActionButton>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

function Detail({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted-foreground">{term}</dt>
      <dd className="text-foreground">{children}</dd>
    </div>
  );
}

function EditCard({ item, label }: { item: ShortlistItemDetail; label: string }) {
  return (
    <ActionDialog
      title={`Edit the card of ${label}`}
      description={NO_CONTACT_HINT}
      size="lg"
      trigger={
        <Button size="sm" variant="outline" data-testid={`shortlist-edit-${item.number}`}>
          Edit card<span className="sr-only"> of {label}</span>
        </Button>
      }
    >
      <ActionForm
        action={updateShortlistItemFormAction}
        hidden={{ id: item.id }}
        fields={[
          { name: "trade", label: "Trade", required: true, defaultValue: item.trade, hint: `Up to ${SHORTLIST_LIMITS.trade} characters` },
          { name: "experienceSummary", label: "Experience", kind: "textarea", optional: true, rows: 3, defaultValue: item.experienceSummary, hint: "e.g. 6 years TIG welding in Saudi Arabia" },
          { name: "assessmentNote", label: "Your assessment", kind: "textarea", optional: true, rows: 3, defaultValue: item.assessmentNote, hint: "The result of the Venkat Sai trade test: what was tested and how they did. Not interview impressions. Leave it empty if there was no test." },
          { name: "includeDocuments", label: "Add the certificates and licences to the CV pack", kind: "checkbox", defaultValue: item.includeDocuments, hint: "Only with full names and the CV pack" },
        ]}
        submitLabel="Save card"
        testId="shortlist-edit-form"
      />
    </ActionDialog>
  );
}

function ConfirmAgreement({ item, label }: { item: ShortlistItemDetail; label: string }) {
  return (
    <ActionDialog
      title={`Did ${label} agree?`}
      description="Confirm only after the worker agreed that Venkat Sai shows their profile to this employer. The link cannot be shared until everyone agreed."
      trigger={
        <Button size="sm" variant="outline" data-testid={`shortlist-consent-${item.number}`}>
          Confirm agreement<span className="sr-only"> of {label}</span>
        </Button>
      }
    >
      <ActionForm
        action={confirmShortlistConsentFormAction}
        hidden={{ id: item.id }}
        fields={[{ name: "method", label: "How did they agree?", kind: "select", required: true, options: CONSENT_METHOD_VALUES.map((v) => ({ value: v, label: CONSENT_METHOD_LABELS[v] })) }]}
        submitLabel="Record agreement"
        testId="shortlist-consent-form"
      />
    </ActionDialog>
  );
}

function CvCopyDialog({ item, label }: { item: ShortlistItemDetail; label: string }) {
  return (
    <ActionDialog
      title={`CV copy for ${label}`}
      description="Upload a copy of the worker's CV with the phone number, email, home address and passport number removed. Trusted employers get it in the CV pack."
      trigger={
        <Button size="sm" variant="outline" data-testid={`shortlist-cv-${item.number}`}>
          {item.cvCopy ? "Replace CV copy" : "Upload CV copy"}
          <span className="sr-only"> of {label}</span>
        </Button>
      }
    >
      <ActionForm
        action={setShortlistCvCopyFormAction}
        hidden={{ id: item.id }}
        fields={[{ name: "checked", label: "I checked the copy: no phone number, email, home address or passport number", kind: "checkbox", required: true }]}
        submitLabel="Save CV copy"
        testId="shortlist-cv-form"
      >
        <FileUpload purpose="shortlist_cv" name="fileId" label="CV copy" description={CV_COPY_HINT} required />
      </ActionForm>
    </ActionDialog>
  );
}

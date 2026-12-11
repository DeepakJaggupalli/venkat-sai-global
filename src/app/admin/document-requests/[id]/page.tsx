import { Ban, MessageCircle, RefreshCw } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { staffTimeZone } from "@/app/admin/pipeline/_shared/server";
import { ActionButton } from "@/components/admin/action-button";
import { CopyLinkButton } from "@/components/admin/copy-link-button";
import { RequestItems, staffItemName } from "@/components/admin/document-requests/request-items";
import { AddItemsDialog } from "@/components/admin/document-requests/request-form";
import { ReviewActions } from "@/components/admin/document-requests/review-actions";
import { DateText } from "@/components/shared/date-text";
import { KeyValueList } from "@/components/shared/key-value-list";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { copyLinkAction, newLinkAction, stopLinkAction } from "@/modules/document-requests/actions";
import { getRequestForStaff } from "@/modules/document-requests/queries";
import { ADMIN_PATH, LANGUAGE_LABELS, REQUEST_STATUS_LABELS, REQUEST_STATUS_TONES, WHATSAPP_KIND_LABELS, whatsappRoutePath } from "@/modules/document-requests/rules";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";

export const metadata: Metadata = { title: "Document request" };

const LINK = "font-medium text-teal-strong underline underline-offset-4";

/**
 * One document request: the person, the link (send on WhatsApp, copy, new link, stop), the documents with their
 * review buttons, and the history counters. Files open only for staff with a document permission (logged).
 */
export default async function DocumentRequestPage({ params }: { params: Promise<{ id: string }> }) {
  await requireFeature("ops.document_requests");
  const ctx = await requireStaff(["candidates.view", "candidates.manage"]);
  const { id } = await params;
  const r = await getRequestForStaff(ctx, id);
  if (!r) notFound();
  const tz = staffTimeZone(ctx);
  const open = r.state === "open";
  const canWhatsapp = open && staffCan(ctx, "candidates.view_contact") && !r.person.optedOut && r.counts.toSend > 0;
  const canRenew = r.status !== "completed" && (open || r.counts.toSend > 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title={`Document request ${r.code}`}
        description={`For ${r.person.name}${r.person.ref ? ` (CV ${r.person.ref})` : ""}. The person sees the documents, their status and any reason you give, in ${LANGUAGE_LABELS[r.language]}.`}
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "Document requests", href: ADMIN_PATH }, { label: r.code }]}
      />

      <SectionCard
        title="The link"
        description={open ? "One private link for this person. Sending, copying and stopping it are recorded." : "The person's link does not work any more. Uploads made before can still be reviewed."}
      >
        <div className="space-y-4" data-testid="drq-link-card">
          <p className="flex flex-wrap items-center gap-2 text-sm">
            <StatusBadge tone={REQUEST_STATUS_TONES[r.state]}>{REQUEST_STATUS_LABELS[r.state]}</StatusBadge>
            {open ? (
              <span>
                Works until <DateText value={r.expiresAt} mode="datetime" timeZone={tz} />
              </span>
            ) : r.closedAt ? (
              <span>
                Closed <DateText value={r.closedAt} mode="datetime" timeZone={tz} />
              </span>
            ) : null}
            {r.person.optedOut ? (
              <StatusBadge size="sm" tone="warning">
                WhatsApp off
              </StatusBadge>
            ) : null}
          </p>
          <div className="flex flex-wrap items-start gap-2">
            {canWhatsapp ? (
              <Button asChild size="sm">
                {/* A plain link (never prefetched): the route reveals and logs the number. */}
                <a href={whatsappRoutePath(r.id)} target="_blank" rel="noopener noreferrer" data-testid="drq-whatsapp">
                  <MessageCircle aria-hidden="true" />
                  {WHATSAPP_KIND_LABELS[r.nextKind]}
                </a>
              </Button>
            ) : null}
            {open ? <CopyLinkButton action={copyLinkAction.bind(null, { id: r.id })} label="Copy the link" testId="drq-copy-link" /> : null}
            {open ? <AddItemsDialog id={r.id} /> : null}
            {canRenew ? (
              <ActionButton
                action={newLinkAction.bind(null, { id: r.id })}
                icon={<RefreshCw aria-hidden="true" />}
                testId="drq-new-link"
                confirm={{
                  title: "Make a new link?",
                  description: open ? "Every earlier link stops working at once and the time starts again. Send the new link to the person." : "The request opens again with a new link. Send it to the person.",
                  confirmLabel: "Make a new link",
                }}
              >
                New link
              </ActionButton>
            ) : null}
            {r.status === "open" ? (
              <ActionButton
                action={stopLinkAction.bind(null, { id: r.id })}
                icon={<Ban aria-hidden="true" />}
                testId="drq-stop-link"
                confirm={{ title: "Stop the link?", description: "The person's link stops working at once. Uploads already made stay here for review.", confirmLabel: "Stop the link", destructive: true }}
              >
                Stop link
              </ActionButton>
            ) : null}
          </div>
          {r.person.optedOut ? <p className="text-sm text-muted-foreground">This number asked not to get WhatsApp messages. Call them, or copy the link and send it another way they agreed to.</p> : null}
        </div>
      </SectionCard>

      <SectionCard title="Documents" description={`${r.counts.toSend} still to send · ${r.counts.waitingReview} to review · ${r.counts.accepted} accepted · ${r.counts.notNeeded} not needed`}>
        <RequestItems
          items={r.items}
          state={r.state}
          canOpenFiles={r.canOpenFiles}
          timeZone={tz}
          actions={(item, flags) =>
            flags.canAccept || flags.canAskAgain || flags.canDrop ? <ReviewActions itemId={item.id} who={staffItemName(item)} canAccept={flags.canAccept} canAskAgain={flags.canAskAgain} canDrop={flags.canDrop} /> : null
          }
        />
      </SectionCard>

      <SectionCard title="Details">
        <KeyValueList
          columns={2}
          items={[
            {
              label: "Person",
              value: (
                <Link href={r.person.href} className={LINK}>
                  {r.person.name}
                  {r.person.ref ? ` (CV ${r.person.ref})` : " (People Portal profile)"}
                </Link>
              ),
            },
            { label: "Mobile", value: r.person.phoneMasked, hint: "Masked. The WhatsApp button reveals it and the reveal is logged." },
            { label: "Language", value: LANGUAGE_LABELS[r.language] },
            {
              label: "Requirement",
              value: r.requirement ? (
                <Link href={`/admin/requirements/${r.requirement.id}`} className={LINK}>
                  {r.requirement.code} {r.requirement.title}
                </Link>
              ) : null,
            },
            { label: "Note to the person", value: r.noteToPerson, fullWidth: true },
            {
              label: "Made",
              value: (
                <>
                  <DateText value={r.createdAt} mode="datetime" timeZone={tz} />
                  {r.createdByName ? ` by ${r.createdByName}` : ""}
                </>
              ),
            },
            {
              label: "Sent on WhatsApp",
              value: r.sentCount ? (
                <>
                  {r.sentCount} time{r.sentCount === 1 ? "" : "s"}, last <DateText value={r.lastSentAt} mode="datetime" timeZone={tz} />
                </>
              ) : (
                "Not yet"
              ),
            },
            {
              label: "Reminders",
              value: r.reminderCount ? (
                <>
                  {r.reminderCount}, last <DateText value={r.lastReminderAt} mode="datetime" timeZone={tz} />
                </>
              ) : (
                "None yet"
              ),
            },
            { label: "Person last opened the page", value: r.lastOpenedAt ? <DateText value={r.lastOpenedAt} mode="datetime" timeZone={tz} /> : "Not yet" },
            { label: "Last upload", value: r.lastUploadAt ? <DateText value={r.lastUploadAt} mode="datetime" timeZone={tz} /> : "None yet" },
          ]}
        />
      </SectionCard>
    </div>
  );
}

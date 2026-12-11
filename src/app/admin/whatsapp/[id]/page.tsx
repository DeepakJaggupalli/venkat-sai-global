import { MessageCirclePlus } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ActionButton } from "@/components/admin/action-button";
import { BatchQueue } from "@/components/admin/whatsapp-batches/batch-queue";
import { MessagePreview } from "@/components/admin/whatsapp-batches/message-preview";
import { DateText } from "@/components/shared/date-text";
import { LinkTabs } from "@/components/shared/link-tabs";
import { PageHeader } from "@/components/shared/page-header";
import { SectionCard } from "@/components/shared/section-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import type { SearchParams } from "@/lib/http";
import { requireStaff, staffCan } from "@/modules/identity/authz";
import { requireFeature } from "@/modules/settings/feature-gate";
import { closeBatchAction } from "@/modules/whatsapp-batches/actions";
import { getBatchQueue, shortlistSourceHref, sourceHref, stopLines } from "@/modules/whatsapp-batches/queries";
import {
  BATCH_OPEN_DAYS,
  BATCH_PERMISSIONS,
  BATCH_STATUS_LABELS,
  BATCH_STATUS_TONE,
  batchPath,
  excludedText,
  LANGUAGE_LABELS,
  newBatchHref,
  PREVIEW_STAND_INS,
  PURPOSE_LABELS,
  PURPOSE_TONE,
  QUEUE_SHOW_LABELS,
  QUEUE_SHOWS,
  SOURCE_LABELS,
  WHATSAPP_PATH,
  type QueueShow,
} from "@/modules/whatsapp-batches/rules";
import { queueShowSchema } from "@/modules/whatsapp-batches/schemas";

import { isUuid, orNotFound, staffTimeZone } from "../../pipeline/_shared/server";

export const metadata: Metadata = { title: "WhatsApp batch" };

/**
 * One batch: the message, who was left out, and the queue. Staff open each chat (a new tab with the message typed
 * in), send it from their own WhatsApp and mark it here.
 */
export default async function WhatsappBatchPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<SearchParams> }) {
  await requireFeature("ops.whatsapp_batches");
  const ctx = await requireStaff([...BATCH_PERMISSIONS]);
  const [{ id }, sp] = await Promise.all([params, searchParams]);
  if (!isUuid(id)) notFound();
  const batch = await orNotFound(getBatchQueue(ctx, id));
  const show = queueShowSchema.parse(sp.show);
  const tz = staffTimeZone(ctx);
  const canOpen = staffCan(ctx, "candidates.view_contact");
  const open = batch.status === "open";
  const source = batch.sourceKind === "shortlist" && batch.sourceId ? await shortlistSourceHref(batch.sourceId) : sourceHref(batch.sourceKind, batch.sourceId);
  const leftOut = excludedText(batch.excluded);
  const showCounts: Record<QueueShow, number> = { to_send: batch.counts.toSend, sent: batch.counts.sent, skipped: batch.counts.skipped, all: batch.rows.length };
  const showHref = (s: QueueShow) => `${batchPath(batch.id)}?show=${s}`;

  return (
    <div className="space-y-6">
      <PageHeader
        title={batch.title}
        description={
          <>
            {batch.templateTitle} · {LANGUAGE_LABELS[batch.language]} · {SOURCE_LABELS[batch.sourceKind]}:{" "}
            {source ? (
              <Link href={source} className="underline underline-offset-2">
                {batch.sourceLabel}
              </Link>
            ) : (
              batch.sourceLabel
            )}
          </>
        }
        meta={
          <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
            <StatusBadge size="sm" tone={BATCH_STATUS_TONE[batch.status]}>
              {BATCH_STATUS_LABELS[batch.status]}
            </StatusBadge>
            <StatusBadge size="sm" tone={PURPOSE_TONE[batch.purpose]}>
              {PURPOSE_LABELS[batch.purpose]}
            </StatusBadge>
            <span>
              Started by {batch.createdByName ?? "a former staff member"}, <DateText value={batch.createdAt} mode="datetime" timeZone={tz} />
            </span>
            {batch.closedAt ? (
              <span>
                · Closed{batch.closedByName ? ` by ${batch.closedByName}` : " automatically"}, <DateText value={batch.closedAt} mode="datetime" timeZone={tz} />
              </span>
            ) : (
              <span>· Closes by itself {BATCH_OPEN_DAYS} days after it started</span>
            )}
          </div>
        }
        breadcrumbs={[{ label: "Command Centre", href: "/admin" }, { label: "WhatsApp messages", href: WHATSAPP_PATH }, { label: batch.title }]}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button asChild variant="outline" size="sm" className="min-h-11 md:min-h-7">
              <Link href={newBatchHref({ kind: "batch", id: batch.id })}>
                <MessageCirclePlus aria-hidden="true" />
                Start a follow-up batch
              </Link>
            </Button>
            {open ? (
              <ActionButton
                action={closeBatchAction.bind(null, { batchId: batch.id })}
                testId="whatsapp-close-batch"
                confirm={{
                  title: "Close this batch?",
                  description: batch.counts.toSend
                    ? `${batch.counts.toSend} ${batch.counts.toSend === 1 ? "person is" : "people are"} still to send. They stay unmarked and no more chats can be opened from this batch.`
                    : "No more chats can be opened from this batch.",
                  confirmLabel: "Close batch",
                }}
              >
                Close batch
              </ActionButton>
            ) : null}
          </div>
        }
      />

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_minmax(0,24rem)]">
        <div className="min-w-0 space-y-4 xl:order-2">
          <SectionCard title="Message" description="Person details and links are filled in for each person when you open their chat.">
            <MessagePreview
              label="Message text"
              body={batch.body}
              values={batch.sharedValues}
              person={{ name: PREVIEW_STAND_INS.name, trade: PREVIEW_STAND_INS.trade, ref: PREVIEW_STAND_INS.ref, upload_link: PREVIEW_STAND_INS.upload_link, pass_link: PREVIEW_STAND_INS.pass_link }}
              fixed={{ office_phone: PREVIEW_STAND_INS.office_phone, status_link: PREVIEW_STAND_INS.status_link }}
              stopLine={batch.purpose === "job_alert" ? stopLines()[batch.language] : null}
            />
          </SectionCard>
          {leftOut ? (
            <p className="text-sm text-muted-foreground" data-testid="whatsapp-batch-left-out">
              Left out when the batch was made: {leftOut}.
            </p>
          ) : null}
        </div>
        <div className="min-w-0 space-y-4 xl:order-1">
          <LinkTabs
            label="Show people"
            activeHref={showHref(show)}
            items={QUEUE_SHOWS.map((s) => ({ href: showHref(s), label: QUEUE_SHOW_LABELS[s], count: showCounts[s] }))}
          />
          <BatchQueue batchId={batch.id} batchOpen={open} canOpen={canOpen} purpose={batch.purpose} rows={batch.rows} show={show} counts={batch.counts} timeZone={tz} />
        </div>
      </div>
    </div>
  );
}

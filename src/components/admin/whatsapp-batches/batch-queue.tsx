"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";

import { ActionButton } from "@/components/admin/action-button";
import { Callout } from "@/components/shared/callout";
import { DateText } from "@/components/shared/date-text";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { Progress } from "@/components/ui/progress";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { WhatsappTemplatePurpose } from "@/db/schema/whatsapp-messages";
import { markOpenedAsSentAction } from "@/modules/whatsapp-batches/actions";
import type { QueueRow } from "@/modules/whatsapp-batches/queries";
import {
  PERSON_KIND_LABELS,
  progressPercent,
  progressText,
  QUEUE_SHOW_LABELS,
  RECIPIENT_STATUS_LABELS,
  RECIPIENT_STATUS_TONE,
  SKIP_REASON_LABELS,
  type BatchCounts,
  type QueueShow,
} from "@/modules/whatsapp-batches/rules";

import { RecipientActions } from "./recipient-actions";

function PersonCell({ row }: { row: QueueRow }) {
  return (
    <div className="min-w-0 space-y-0.5">
      <div className="flex flex-wrap items-center gap-2">
        {row.href ? (
          <Link href={row.href} className="font-medium hover:underline">
            {row.name}
          </Link>
        ) : (
          <span className="font-medium">{row.name}</span>
        )}
        <StatusBadge size="sm" tone="neutral" dot={false}>
          {PERSON_KIND_LABELS[row.kind]}
        </StatusBadge>
      </div>
      <p className="text-xs text-muted-foreground">{[row.trade, row.ref].filter(Boolean).join(" · ") || "No trade or reference"}</p>
    </div>
  );
}

/**
 * The queue of a batch: the next person to message, then everyone (filtered by the page's tabs). After a person is
 * marked, focus moves on to the next person still to send, and the progress line is announced.
 */
export function BatchQueue({
  batchId,
  batchOpen,
  canOpen,
  purpose,
  rows,
  show,
  counts,
  timeZone,
}: {
  batchId: string;
  batchOpen: boolean;
  canOpen: boolean;
  purpose: WhatsappTemplatePurpose;
  rows: QueueRow[];
  show: QueueShow;
  counts: BatchCounts;
  timeZone: string;
}) {
  const progressRef = useRef<HTMLParagraphElement>(null);
  const tableRef = useRef<HTMLDivElement>(null);
  /** Position of the person just marked, until the refreshed rows arrive. */
  const movedFrom = useRef<number | null>(null);

  useEffect(() => {
    const after = movedFrom.current;
    if (after === null) return;
    const marked = rows.find((r) => r.position === after);
    if (marked?.status === "to_send") return;
    movedFrom.current = null;
    const next = rows.find((r) => r.status === "to_send" && r.position > after) ?? rows.find((r) => r.status === "to_send");
    const selector = next ? `[data-queue-open="${next.id}"], [data-queue-sent="${next.id}"]` : null;
    const target = (selector ? (tableRef.current?.querySelector<HTMLElement>(selector) ?? document.querySelector<HTMLElement>(selector)) : null) ?? progressRef.current;
    target?.focus();
  }, [rows]);

  const onDone = (recipientId: string) => {
    movedFrom.current = rows.find((r) => r.id === recipientId)?.position ?? null;
  };

  const total = rows.length;
  const next = batchOpen ? rows.find((r) => r.status === "to_send") : undefined;
  const openedWaiting = rows.filter((r) => r.status === "to_send" && r.openedAt).length;
  const shown = show === "all" ? rows : rows.filter((r) => r.status === show);
  const progress = progressText(counts);

  return (
    <div className="space-y-4" data-testid="whatsapp-queue">
      <div className="space-y-1.5">
        <Progress value={progressPercent(counts)} aria-label="Batch progress" aria-valuetext={progress} className="h-2" />
        <p ref={progressRef} tabIndex={-1} aria-live="polite" className="text-sm text-muted-foreground outline-none" data-testid="whatsapp-queue-progress">
          {progress}
        </p>
      </div>

      {batchOpen && !canOpen ? (
        <Callout tone="info" title="Opening chats needs permission to see contact details">
          You can follow the progress and mark people, but only staff who may see phone numbers can open the chats.
        </Callout>
      ) : null}

      {next ? (
        <section aria-labelledby="whatsapp-next-heading" className="flex flex-col gap-3 rounded-xl border border-border bg-card p-4 lg:flex-row lg:items-center lg:justify-between" data-testid="whatsapp-next-person">
          <div className="min-w-0 space-y-1">
            <h2 id="whatsapp-next-heading" className="text-sm font-medium text-muted-foreground">
              Next: {next.position} of {total}
            </h2>
            <PersonCell row={next} />
            <p className="font-mono text-xs text-muted-foreground">{next.phoneMasked}</p>
          </div>
          <RecipientActions batchId={batchId} row={next} purpose={purpose} canOpen={canOpen} batchOpen={batchOpen} onDone={onDone} idPrefix="next" />
        </section>
      ) : null}

      {batchOpen && openedWaiting ? (
        <div className="flex flex-wrap items-center gap-3">
          <ActionButton
            action={markOpenedAsSentAction.bind(null, { batchId })}
            confirm={{
              title: `Mark ${openedWaiting} opened ${openedWaiting === 1 ? "chat" : "chats"} as sent?`,
              description: "Use this when you sent the messages but did not tick them off. People whose chat was never opened stay in the queue.",
              confirmLabel: "Mark as sent",
            }}
          >
            Mark opened chats as sent ({openedWaiting})
          </ActionButton>
        </div>
      ) : null}

      {shown.length ? (
        <div ref={tableRef} className="max-h-[40rem] overflow-y-auto rounded-xl border border-border bg-card" data-testid="whatsapp-queue-table">
          <Table>
            <caption className="sr-only">People in this batch: {QUEUE_SHOW_LABELS[show].toLowerCase()}</caption>
            <TableHeader className="sticky top-0 z-10 bg-card">
              <TableRow>
                <TableHead className="w-12">#</TableHead>
                <TableHead>Person</TableHead>
                <TableHead>Number</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>
                  <span className="sr-only">Actions</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {shown.map((row) => (
                <TableRow key={row.id} data-status={row.status}>
                  <TableCell className="tabular-nums text-muted-foreground">{row.position}</TableCell>
                  <TableCell>
                    <PersonCell row={row} />
                  </TableCell>
                  <TableCell className="font-mono text-xs">{row.phoneMasked}</TableCell>
                  <TableCell>
                    <div className="space-y-1">
                      <StatusBadge size="sm" tone={RECIPIENT_STATUS_TONE[row.status]}>
                        {RECIPIENT_STATUS_LABELS[row.status]}
                      </StatusBadge>
                      {row.skipReason ? <p className="text-xs text-muted-foreground">{SKIP_REASON_LABELS[row.skipReason]}</p> : null}
                      {row.doneAt ? (
                        <p className="text-xs text-muted-foreground">
                          {row.doneByName ?? "Someone"}, <DateText value={row.doneAt} mode="datetime" timeZone={timeZone} />
                        </p>
                      ) : row.openedAt ? (
                        <p className="text-xs text-muted-foreground">
                          Chat opened by {row.openedByName ?? "someone"}, <DateText value={row.openedAt} mode="datetime" timeZone={timeZone} />
                        </p>
                      ) : null}
                    </div>
                  </TableCell>
                  <TableCell className="text-right">
                    <RecipientActions batchId={batchId} row={row} purpose={purpose} canOpen={canOpen} batchOpen={batchOpen} onDone={onDone} />
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      ) : (
        <EmptyState
          size="sm"
          title={show === "to_send" ? "Nobody left to message" : `Nobody here: ${QUEUE_SHOW_LABELS[show].toLowerCase()}`}
          description={show === "to_send" && batchOpen ? "Everyone in this batch is marked. Close the batch when you are done." : undefined}
        />
      )}
    </div>
  );
}

import "server-only";

import { after } from "next/server";

import type { DbOrTx } from "@/db";
import type { HelpRequestKind, HelpRequestSource } from "@/db/schema/help-requests";
import { logger } from "@/lib/logger";
import { type NotificationChannel, notify, notifyStaff } from "@/modules/notifications";
import { notifyBusinessInbox } from "@/modules/operations/business-inbox";
import { defaultWorkerId, processUntil } from "@/server/tasks/processor";

import { HELP_KIND_LABELS, HELP_SOURCE_LABELS } from "./labels";

/**
 * Staff alerts for urgent help requests ("help.requested"). Every alert goes on its own task queue, processed right
 * after the response (processAlertsSoon), so it never waits for the 5-minute cron tick; the tick and `npm run worker`
 * stay the fallback because they process every queue. Alert data carries no message text; only the business inbox
 * copy carries phone numbers (the same rule as cv.received).
 */
export const URGENT_ALERT_QUEUE = "urgent";
const EVENT = "help.requested" as const;
const PERMISSION = "candidates.manage" as const;
/**
 * Staff alerts add SMS and WhatsApp per call instead of in the event defaults: a default channel would switch that channel
 * on for the whole "recruitment" preference category (categoryChannelDefault). Flags, verified phone, WhatsApp consent,
 * template and opt-outs still apply (decideChannel).
 */
const STAFF_CHANNELS: NotificationChannel[] = ["in_app", "email", "sms", "whatsapp"];

export type HelpAlertFacts = {
  id: string;
  code: string;
  kind: HelpRequestKind;
  source: HelpRequestSource;
  name: string | null;
  trade: string | null;
  employer: string | null;
  countryName: string | null;
  contactPhone: string;
  whatsappPhone: string | null;
};

export function helpRequestPath(id: string): string {
  return `/admin/help-requests/${id}`;
}

function alertData(f: HelpAlertFacts): Record<string, unknown> {
  return {
    forStaff: true,
    code: f.code,
    name: f.name ?? undefined,
    kindText: HELP_KIND_LABELS[f.kind],
    countryName: f.countryName ?? undefined,
    trade: f.trade ?? undefined,
    employer: f.employer ?? undefined,
    via: HELP_SOURCE_LABELS[f.source],
  };
}

function inboxCopy(f: HelpAlertFacts, data: Record<string, unknown>, tx: DbOrTx): Promise<void> {
  return notifyBusinessInbox({ event: EVENT, data: { ...data, phone: f.contactPhone, whatsapp: f.whatsappPhone ?? undefined }, link: helpRequestPath(f.id) }, tx, { queue: URGENT_ALERT_QUEUE });
}

/** A new request: every candidates.manage holder and the business inbox. */
export async function alertNew(f: HelpAlertFacts, tx: DbOrTx): Promise<void> {
  const data = alertData(f);
  await notifyStaff({ event: EVENT, permission: PERMISSION, data, link: helpRequestPath(f.id), channels: STAFF_CHANNELS, dedupeKey: `help-new:${f.id}` }, { tx, queue: URGENT_ALERT_QUEUE });
  await inboxCopy(f, data, tx);
}

/** The worker pressed again: the assignee only once someone has taken it, otherwise every holder. */
export async function alertUpdate(f: HelpAlertFacts & { eventId: string; kindChanged: boolean; assigneeUserId: string | null }, tx: DbOrTx): Promise<void> {
  const data = { ...alertData(f), update: true, kindChanged: f.kindChanged || undefined };
  const input = { event: EVENT, data, link: helpRequestPath(f.id), channels: STAFF_CHANNELS, dedupeKey: `help-update:${f.eventId}` };
  if (f.assigneeUserId) await notify({ ...input, recipients: [{ userId: f.assigneeUserId }] }, { tx, queue: URGENT_ALERT_QUEUE });
  else await notifyStaff({ ...input, permission: PERMISSION }, { tx, queue: URGENT_ALERT_QUEUE });
}

/** "35 minutes" / "2 hours" (English, staff alerts). */
export function waitingText(since: Date, now: Date): string {
  const minutes = Math.max(1, Math.round((now.getTime() - since.getTime()) / 60_000));
  if (minutes < 120) return `${minutes} ${minutes === 1 ? "minute" : "minutes"}`;
  return `${Math.round(minutes / 60)} hours`;
}

/** Nobody took the request in time: every holder and the business inbox, once. */
export async function alertReminder(f: HelpAlertFacts & { createdAt: Date; now: Date }, tx: DbOrTx): Promise<void> {
  const data = { ...alertData(f), reminder: true, waiting: waitingText(f.createdAt, f.now) };
  await notifyStaff({ event: EVENT, permission: PERMISSION, data, link: helpRequestPath(f.id), channels: STAFF_CHANNELS, dedupeKey: `help-remind:${f.id}` }, { tx, queue: URGENT_ALERT_QUEUE });
  await inboxCopy(f, data, tx);
}

/**
 * Process the urgent queue right after the response. Only tasks on that queue are claimed, so no other module's
 * work runs in the worker's request. Outside a request scope (tests, the worker) after() throws and the queued tasks
 * are left to the cron tick and the worker.
 */
export function processAlertsSoon(): void {
  try {
    after(async () => {
      try {
        await processUntil({ queue: URGENT_ALERT_QUEUE, deadline: Date.now() + 30_000, minRemainingMs: 5_000, concurrency: 4, workerId: defaultWorkerId("help") });
      } catch (error) {
        logger.warn("Immediate urgent alert run failed; the task queue will retry", { error });
      }
    });
  } catch {
    // Not in a request scope: the cron tick and the worker process the urgent queue.
  }
}

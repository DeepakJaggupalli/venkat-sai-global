import "server-only";

import { and, eq, inArray } from "drizzle-orm";

import { SUPER_ADMIN_ROLE_KEY } from "@/config/permissions";
import { db } from "@/db";
import { notificationEventRules, roles, userRoles } from "@/db/schema";
import { env } from "@/lib/env";
import { logger } from "@/lib/logger";
import { queueStaffAlert } from "@/modules/push/queue";
import { isStaffPushEvent, pickedStaff } from "@/modules/push/staff-alerts";
import { getSettings, isFeatureEnabled } from "@/modules/settings";
import { enqueueTask } from "@/server/tasks/queue";

import type { EventMeta } from "./channels";
import type { NotificationChannel, NotificationEvent } from "./events";

/**
 * Notification controls applied by the dispatch engine (dispatch.ts). They only narrow what templates, preferences,
 * the global channel switches and the event switches already allow; they never re-enable an opt-out or a switched-off
 * channel (decideChannel still runs first). Mandatory events keep every channel.
 *
 *  notifications.event_rules  per event: each channel Default / On / Off, staff roles for staff alerts, phone push off.
 *  notifications.quiet_hours  SMS and WhatsApp of non-mandatory events wait until the quiet hours end (office time zone);
 *                             one deferred "notifications.dispatch" per dispatch carries the held recipients.
 *  notifications.staff_push   staff phone push alerts (src/modules/push/staff-alerts.ts), queued after each chunk.
 */

/** Events that go to staff by permission (notifyStaff): the rule's staff roles apply to these. */
export const STAFF_ROLE_EVENTS = [
  "application.received",
  "approval.submitted",
  "billing.dispute_updated",
  "booking.received",
  "callback.requested",
  "campus_drive.requested",
  "checkin.contract_problem",
  "compliance.due_digest",
  "cv.received",
  "document_request.uploaded",
  "documents.expiry_digest",
  "emergency.case_alert",
  "emigrate_permissions.expiry_digest",
  "employer_papers.expiry_digest",
  "employer_shortlist.answered",
  "employer_watch.changed",
  "enquiry.received",
  "family.cannot_reach",
  "help.requested",
  "interview.response_received",
  "interview_scores.submitted",
  "leave.decided",
  "leave.requested",
  "live_chat.started",
  "message.received",
  "mobilisation.document_submitted",
  "offer.responded",
  "online_interview.starting",
  "question.received",
  "quote.responded",
  "org.orphaned",
  "partner.settlement_updated",
  "partner.submission_received",
  "partner_trust.money_reported",
  "placement.joined",
  "placement.mobilisation_update",
  "requirement.received",
  "requirement.status_changed",
  "resume.requested",
  "returning.contracts_ending",
  "returning.worker_back",
  "salary.checks_ready",
  "salary.problem",
  "social.post_failed",
  "story.received",
  "story.withdrawn",
  "support.sla_breached",
  "training.attendance_missing",
  "training.enrolment_received",
  "welfare.insurance_digest",
  "work.assigned",
  "work.reminder",
] as const satisfies readonly NotificationEvent[];

const STAFF_ROLE_EVENT_SET: ReadonlySet<string> = new Set(STAFF_ROLE_EVENTS);
/** Channels quiet hours hold back (in-app and email are never held). */
const QUIET_CHANNELS: ReadonlySet<NotificationChannel> = new Set(["sms", "whatsapp"]);
const QUIET_SUFFIX = ":quiet";

export function isStaffRoleEvent(event: string): boolean {
  return STAFF_ROLE_EVENT_SET.has(event);
}

export type RuleChannelChoices = Partial<Record<NotificationChannel, boolean>>;

/** The rule in force for one dispatch (loaded once per dispatch). */
export type DispatchRule = {
  /** The office's explicit choices (missing = the event's code default). */
  channels: RuleChannelChoices;
  /** Staff phone push: false = off; null / true = on for staff who picked the event. */
  push: boolean | null;
  respectQuietHours: boolean;
  /** A deferred quiet-hours dispatch: it sends only the held channels (the rule's "On" channels already went out). */
  quietRun: boolean;
  /** End of the current quiet hours when they apply right now, else null. */
  quietUntil: Date | null;
  /** SMS / WhatsApp held for the quiet end, per recipient (filled while planning, sent by afterRuleChunk). */
  held: Map<string, { recipient: Record<string, unknown>; channels: Set<NotificationChannel> }>;
};

// ---------------------------------------------------------------------------
// Quiet hours (pure)
// ---------------------------------------------------------------------------

function localClock(now: Date, timeZone: string): { hour: number; minute: number; second: number } {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone, hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return { hour: get("hour") % 24, minute: get("minute"), second: get("second") };
}

/**
 * When `now` falls inside the quiet hours [start, end) (whole hours, 24-hour clock, in `timeZone`), the moment they
 * end; otherwise null. start > end spans midnight (21 to 8); start === end means no quiet hours.
 */
export function quietWindow(now: Date, start: number, end: number, timeZone: string): Date | null {
  if (!Number.isInteger(start) || !Number.isInteger(end) || start === end || start < 0 || start > 23 || end < 0 || end > 23) return null;
  let clock: { hour: number; minute: number; second: number };
  try {
    clock = localClock(now, timeZone);
  } catch {
    return null;
  }
  const inside = start < end ? clock.hour >= start && clock.hour < end : clock.hour >= start || clock.hour < end;
  if (!inside) return null;
  const nowSeconds = clock.hour * 3600 + clock.minute * 60 + clock.second;
  const waitSeconds = (((end * 3600 - nowSeconds) % 86_400) + 86_400) % 86_400;
  const until = new Date(now.getTime() + waitSeconds * 1000);
  until.setUTCMilliseconds(0);
  return until;
}

// ---------------------------------------------------------------------------
// Loading and applying the rule
// ---------------------------------------------------------------------------

function choicesOf(row: typeof notificationEventRules.$inferSelect | undefined): RuleChannelChoices {
  if (!row) return {};
  const out: RuleChannelChoices = {};
  if (row.inApp !== null) out.in_app = row.inApp;
  if (row.email !== null) out.email = row.email;
  if (row.sms !== null) out.sms = row.sms;
  if (row.whatsapp !== null) out.whatsapp = row.whatsapp;
  return out;
}

/** A deferred quiet-hours dispatch: never held again and never pushes again. */
function isQuietRun(dispatchKey: string): boolean {
  return dispatchKey.endsWith(QUIET_SUFFIX);
}

/**
 * The rule for one dispatch. Switch notifications.event_rules off = the code defaults (no row is read); switch
 * notifications.quiet_hours off = sent at any time. Never throws: a failure falls back to the defaults.
 */
export async function loadEventRule(event: NotificationEvent, dispatchKey: string, now = new Date()): Promise<DispatchRule> {
  const rule: DispatchRule = { channels: {}, push: null, respectQuietHours: true, quietRun: isQuietRun(dispatchKey), quietUntil: null, held: new Map() };
  try {
    const [rulesOn, quietOn] = await Promise.all([isFeatureEnabled("notifications.event_rules"), isFeatureEnabled("notifications.quiet_hours")]);
    if (rulesOn) {
      const [row] = await db.select().from(notificationEventRules).where(eq(notificationEventRules.eventKey, event)).limit(1);
      rule.channels = choicesOf(row);
      rule.push = row?.push ?? null;
      rule.respectQuietHours = row?.respectQuietHours ?? true;
    }
    if (quietOn && rule.respectQuietHours && !rule.quietRun) {
      const s = await getSettings(["notifications.quiet_hours_start", "notifications.quiet_hours_end"]);
      rule.quietUntil = quietWindow(now, s["notifications.quiet_hours_start"], s["notifications.quiet_hours_end"], env().DEFAULT_TIMEZONE);
    }
  } catch (error) {
    logger.warn("Notification rule could not be loaded; the defaults apply", { event, error });
  }
  return rule;
}

/** The event with the channels the rule turns on added to its defaults (Off is applied per channel by applyRule). */
export function ruleEvent(event: EventMeta, rule: DispatchRule): EventMeta {
  if (rule.quietRun) return event;
  const on = (Object.keys(rule.channels) as NotificationChannel[]).filter((c) => rule.channels[c] === true && !event.defaultChannels.includes(c));
  return on.length ? { ...event, defaultChannels: [...event.defaultChannels, ...on] } : event;
}

/** A caller's own channel list with the channels the rule turns on added (null = the event defaults, see ruleEvent). */
export function ruleChannels(channels: NotificationChannel[] | null | undefined, rule: DispatchRule): NotificationChannel[] | null {
  if (rule.quietRun || !channels?.length) return channels ?? null;
  const on = (Object.keys(rule.channels) as NotificationChannel[]).filter((c) => rule.channels[c] === true && !channels.includes(c));
  return on.length ? [...channels, ...on] : channels;
}

/**
 * What the rule does to a channel the engine would send: "off" (skipped as channel_disabled), "hold" (quiet hours)
 * or "keep". Channels that are already skipped keep their own reason. Mandatory events are never changed.
 */
export function applyRule(rule: DispatchRule, event: EventMeta, channel: NotificationChannel, sending: boolean): "keep" | "off" | "hold" {
  if (!sending || event.mandatory) return "keep";
  if (rule.channels[channel] === false) return "off";
  if (rule.quietUntil && rule.respectQuietHours && QUIET_CHANNELS.has(channel)) return "hold";
  return "keep";
}

/** Remember a held channel for the deferred dispatch (recipient = the dispatch payload's recipient input). */
export function holdChannel(rule: DispatchRule, recipient: Record<string, unknown>, channel: NotificationChannel): void {
  const key = JSON.stringify(recipient);
  const entry = rule.held.get(key) ?? { recipient, channels: new Set<NotificationChannel>() };
  entry.channels.add(channel);
  rule.held.set(key, entry);
}

type ChunkFacts = {
  event: EventMeta;
  data: Record<string, unknown>;
  link: string | null;
  base: { organizationId?: string | null };
  dispatchKey: string;
  rule: DispatchRule;
  /** Offset of the chunk in the dispatch (keeps the queued tasks of one dispatch apart). */
  chunk: number;
};

/**
 * After a chunk is dispatched: queue the held SMS / WhatsApp for the quiet end, then the staff phone push. Failures are
 * logged, never thrown (the chunk's messages are already recorded and sent).
 */
export async function afterRuleChunk(recipientUserIds: (string | null)[], c: ChunkFacts): Promise<void> {
  const suffix = c.chunk ? `:${c.chunk}` : "";
  if (c.rule.held.size && c.rule.quietUntil) {
    const held = [...c.rule.held.values()];
    c.rule.held.clear();
    const channels = [...new Set(held.flatMap((h) => [...h.channels]))];
    const dedupeKey = `${c.dispatchKey}${QUIET_SUFFIX}`;
    try {
      await enqueueTask(
        "notifications.dispatch",
        { event: c.event.key, data: c.data, link: c.link, channels, organizationId: c.base.organizationId ?? null, dedupeKey, recipients: held.map((h) => h.recipient) },
        { runAt: c.rule.quietUntil, dedupeKey: `notify:${dedupeKey}${suffix}` },
      );
    } catch (error) {
      logger.warn("Messages held for quiet hours could not be queued", { event: c.event.key, error });
    }
  }

  if (!isStaffPushEvent(c.event.key) || c.rule.push === false || c.rule.quietRun) return;
  if (c.event.key === "requirement.received" && c.data.source !== "public_form") return;
  const event = c.event.key;
  const recipients = [...new Set(recipientUserIds.filter((id): id is string => Boolean(id)))];
  if (!recipients.length) return;
  const code = typeof c.data.code === "string" ? c.data.code : null;
  const runAt = !c.event.mandatory && c.rule.respectQuietHours && c.rule.quietUntil ? c.rule.quietUntil : null;
  try {
    if (!(await isFeatureEnabled("notifications.staff_push"))) return;
    // Only staff who picked the event; their permission is checked again when the alert is sent.
    const userIds = await pickedStaff(recipients, event);
    if (!userIds.length) return;
    await queueStaffAlert({ userIds, event, code, link: c.link, runAt, dedupeKey: `push.staff:${c.dispatchKey}${suffix}` });
  } catch (error) {
    logger.warn("Staff phone alert could not be queued", { event: c.event.key, error });
  }
}

/**
 * Staff fan-out (dispatchToStaff): when the rule names staff roles, keep only staff holding one of them. Super admins
 * are always kept. Switch notifications.event_rules off or no roles = everyone with the permission.
 */
export async function keepRuleRoles(event: string, userIds: string[]): Promise<string[]> {
  if (!userIds.length || !isStaffRoleEvent(event)) return userIds;
  try {
    if (!(await isFeatureEnabled("notifications.event_rules"))) return userIds;
    const [row] = await db.select({ keys: notificationEventRules.staffRoleKeys }).from(notificationEventRules).where(eq(notificationEventRules.eventKey, event)).limit(1);
    if (!row?.keys.length) return userIds;
    const rows = await db
      .selectDistinct({ userId: userRoles.userId })
      .from(userRoles)
      .innerJoin(roles, and(eq(roles.id, userRoles.roleId), eq(roles.scope, "platform")))
      .where(and(inArray(userRoles.userId, userIds), inArray(roles.key, [...row.keys, SUPER_ADMIN_ROLE_KEY])));
    const kept = new Set(rows.map((r) => r.userId));
    return userIds.filter((id) => kept.has(id));
  } catch (error) {
    logger.warn("Staff roles of the notification rule could not be applied; everyone with the permission gets it", { event, error });
    return userIds;
  }
}

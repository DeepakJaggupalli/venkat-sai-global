import "server-only";

import { and, desc, eq, gte, inArray, isNotNull, isNull, sql } from "drizzle-orm";

import { verifiedPhone } from "@/app/talent/_lib/dashboard-queries";
import { db } from "@/db";
import { candidateProfiles, cvSubmissions, helpRequests, pushSubscriptions, tasks, users, workerCheckins } from "@/db/schema";
import type { CareCheckinKind } from "@/db/schema/worker-checkins";
import { isLocale, type Locale } from "@/i18n/config";
import { integrations } from "@/lib/env";
import { logger } from "@/lib/logger";
import { audit } from "@/modules/audit";
import { candidateIsMinorSql } from "@/modules/candidates/minor-sql";
import type { SessionUser } from "@/modules/identity/session";
import { notify } from "@/modules/notifications";
import { sendOne } from "@/modules/push/service";
import { getSetting, getSettings } from "@/modules/settings";
import { enabledFeatures, featureOff, featureOn } from "@/modules/settings/feature-gate";

import { careTranslator } from "./i18n";
import { CARE_KIND_DAY_SETTINGS, CARE_KIND_FEATURES, CARE_KIND_LABELS, CARE_KINDS_IN_ORDER, checkinPath, checkinQuestions, type CheckinQuestion } from "./labels";

/**
 * Care after flying (care.after_flying): check-ins after arrival and at month 1, 3 and 6 on the existing worker
 * check-ins (same table, link, page and task). This file holds the schedule, which questions a check-in asks now,
 * the notice to the worker's own People Portal account, the People Portal card data and the urgent staff task after
 * "I need help". Answers stay with the Venkat Sai team: nothing here is read by employer pages, exports or reports.
 */

export type CheckinSlot = { kind: CareCheckinKind | null; day: number };

/** Notices go out for care check-ins made in the last two weeks (a worker is never told about an old one). */
const NOTIFY_WITHIN_DAYS = 14;
const NOTIFY_BATCH = 500;
const STAFF_TOPIC = "staff_alerts";
const OPEN_TASK_STATUSES = ["todo", "in_progress"] as const;

/**
 * The care check-ins to make: each kind whose switch is on, on its day from Settings. Each day must come after the
 * day of the kind before it; a kind whose day does not is skipped (and logged) so the order never breaks.
 */
export async function careSchedule(): Promise<CheckinSlot[]> {
  const [on, days] = await Promise.all([enabledFeatures(), getSettings(Object.values(CARE_KIND_DAY_SETTINGS))]);
  const slots: CheckinSlot[] = [];
  let previous = 0;
  for (const kind of CARE_KINDS_IN_ORDER) {
    const day = Number(days[CARE_KIND_DAY_SETTINGS[kind]]);
    if (!Number.isInteger(day) || day <= previous) {
      logger.warn("care check-ins: day skipped (must come after the check-in before it)", { kind, day, previous });
      continue;
    }
    previous = day;
    if (on.has(CARE_KIND_FEATURES[kind])) slots.push({ kind, day });
  }
  return slots;
}

/**
 * What a check-in asks now: while care after flying is off every check-in is a classic one (the three questions),
 * whatever kind it was made as; the accommodation question has its own switch.
 */
export async function checkinQuestionsNow(kind: CareCheckinKind | null): Promise<{ kind: CareCheckinKind | null; questions: CheckinQuestion[] }> {
  const on = await enabledFeatures();
  const effective = on.has("care.after_flying") ? kind : null;
  return { kind: effective, questions: checkinQuestions(effective, on.has("care.accommodation_question")) };
}

/** Our own help line from Settings (Care after flying), one entry per line; empty when not set. */
export async function careExtraContacts(): Promise<string[]> {
  const value = await getSetting("care.extra_contacts").catch(() => "");
  return String(value ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

/** People Portal accounts linked to these CV phone numbers: active, VERIFIED phone, never a minor. */
async function linkedAccounts(phones: string[]): Promise<Map<string, string>> {
  if (!phones.length) return new Map();
  const rows = await db
    .select({ userId: users.id, phone: users.phone, minor: sql<boolean>`coalesce(${candidateIsMinorSql}, false)` })
    .from(users)
    .leftJoin(candidateProfiles, and(eq(candidateProfiles.userId, users.id), isNull(candidateProfiles.deletedAt)))
    .where(and(inArray(users.phone, phones), isNotNull(users.phoneVerifiedAt), eq(users.status, "active")));
  return new Map(rows.flatMap((r) => (r.phone && !r.minor ? [[r.phone, r.userId] as const] : [])));
}

/** Phone push to the worker's own browsers (never staff alert subscriptions): the check-in title and link, no names. */
async function pushToWorker(userId: string, checkinId: string, code: string): Promise<void> {
  if (!integrations.webPush()) return;
  const subs = await db.select().from(pushSubscriptions).where(eq(pushSubscriptions.userId, userId));
  for (const sub of subs) {
    if (!sub.topics.some((topic) => topic !== STAFF_TOPIC)) continue;
    const locale: Locale = isLocale(sub.locale) ? sub.locale : "en";
    const t = careTranslator(locale);
    await sendOne(sub, { title: t("push.title"), body: t("push.body"), url: `${checkinPath(code)}?lang=${locale}`, tag: `care-${checkinId}` });
  }
}

/**
 * care.notify: tell the worker's own People Portal account (linked by verified phone; adults only) that a care
 * check-in is due, in-app and by email (event care.checkin_due) and by phone push. Each check-in is told once
 * (notifiedAt is claimed first). Workers without a linked account get the link on WhatsApp from staff, as before.
 */
export async function notifyDueCareCheckins(now: Date = new Date()): Promise<number> {
  const on = await enabledFeatures();
  if (!on.has("care.notify")) return 0;
  const rows = await db
    .select({ id: workerCheckins.id, code: workerCheckins.code, kind: workerCheckins.kind, phone: cvSubmissions.phone })
    .from(workerCheckins)
    .innerJoin(cvSubmissions, eq(cvSubmissions.id, workerCheckins.cvSubmissionId))
    .where(
      and(
        isNotNull(workerCheckins.kind),
        isNull(workerCheckins.notifiedAt),
        inArray(workerCheckins.status, ["due", "sent"]),
        gte(workerCheckins.createdAt, new Date(now.getTime() - NOTIFY_WITHIN_DAYS * 86_400_000)),
        eq(cvSubmissions.status, "departed"),
      ),
    )
    .limit(NOTIFY_BATCH);
  const due = rows.filter((r) => r.kind && on.has(CARE_KIND_FEATURES[r.kind]));
  const accounts = await linkedAccounts([...new Set(due.map((r) => r.phone))]);
  let told = 0;
  for (const row of due) {
    const userId = accounts.get(row.phone);
    if (!userId || !row.kind) continue;
    const kind = row.kind;
    const claimed = await db.transaction(async (tx) => {
      const [claim] = await tx
        .update(workerCheckins)
        .set({ notifiedAt: now, updatedAt: now })
        .where(and(eq(workerCheckins.id, row.id), isNull(workerCheckins.notifiedAt)))
        .returning({ id: workerCheckins.id });
      if (!claim) return false;
      await notify(
        { event: "care.checkin_due", recipients: [{ userId }], data: { kind: CARE_KIND_LABELS[kind] }, link: checkinPath(row.code), dedupeKey: `care.checkin_due:${row.id}` },
        { tx },
      );
      return true;
    });
    if (!claimed) continue;
    told += 1;
    try {
      await pushToWorker(userId, row.id, row.code);
    } catch (error) {
      logger.warn("care check-ins: phone push failed", { errorName: error instanceof Error ? error.name : typeof error });
    }
  }
  if (told) logger.info("care check-ins: workers told", { told });
  return told;
}

export type CareCheckinForUser = { code: string; kind: CareCheckinKind };

/**
 * People Portal home card: the newest care check-in waiting for an answer on a Departed CV with the account's
 * VERIFIED phone. Null for minors, while switched off, or when nothing waits.
 */
export async function careCheckinForUser(user: Pick<SessionUser, "id" | "phone" | "phoneVerifiedAt">): Promise<CareCheckinForUser | null> {
  const phone = verifiedPhone(user);
  if (!phone || !(await featureOn("care.portal_card"))) return null;
  const [profile] = await db
    .select({ minor: sql<boolean>`coalesce(${candidateIsMinorSql}, false)` })
    .from(candidateProfiles)
    .where(and(eq(candidateProfiles.userId, user.id), isNull(candidateProfiles.deletedAt)))
    .limit(1);
  if (profile?.minor) return null;
  const [row] = await db
    .select({ code: workerCheckins.code, kind: workerCheckins.kind })
    .from(workerCheckins)
    .innerJoin(cvSubmissions, eq(cvSubmissions.id, workerCheckins.cvSubmissionId))
    .where(and(eq(cvSubmissions.phone, phone), eq(cvSubmissions.status, "departed"), isNotNull(workerCheckins.kind), inArray(workerCheckins.status, ["due", "sent"])))
    .orderBy(desc(workerCheckins.dayMark), desc(workerCheckins.createdAt))
    .limit(1);
  return row?.kind ? { code: row.code, kind: row.kind } : null;
}

/**
 * care.help_task: after "I need help" (check-in link or People Portal), one urgent staff task linked to the help
 * request when it concerns a worker abroad (Departed CV), unless an open task for it exists. The task carries the
 * request code only, never the worker's message. Skipped while staff tasks (ops.staff_tasks) are off. Never throws:
 * the help request is already saved and alerted.
 */
export async function careHelpTask(helpRequestCode: string): Promise<void> {
  try {
    // The task is only useful while staff tasks are on (otherwise nobody sees it).
    if (await featureOff("care.help_task", "ops.staff_tasks")) return;
    const [request] = await db
      .select({ id: helpRequests.id, code: helpRequests.code })
      .from(helpRequests)
      .innerJoin(cvSubmissions, eq(cvSubmissions.id, helpRequests.cvSubmissionId))
      .where(and(eq(helpRequests.code, helpRequestCode), eq(cvSubmissions.status, "departed")))
      .limit(1);
    if (!request) return;
    await db.transaction(async (tx) => {
      await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${`care-help-task:${request.id}`}, 0))`);
      const [open] = await tx
        .select({ id: tasks.id })
        .from(tasks)
        .where(and(eq(tasks.relatedType, "help_request"), eq(tasks.relatedId, request.id), inArray(tasks.status, [...OPEN_TASK_STATUSES])))
        .limit(1);
      if (open) return;
      const now = new Date();
      const [task] = await tx
        .insert(tasks)
        .values({
          title: `Urgent help: ${request.code}`,
          description: "A worker abroad pressed I need help. Open the help request and call them now.",
          priority: "urgent",
          dueAt: now,
          createdByUserId: null,
          relatedType: "help_request",
          relatedId: request.id,
        })
        .returning({ id: tasks.id });
      await audit({ action: "care.help_task_created", entityType: "task", entityId: task!.id, actorType: "system", metadata: { helpRequestId: request.id }, tx });
    });
  } catch (error) {
    logger.warn("care: urgent help task not made", { errorName: error instanceof Error ? error.name : typeof error });
  }
}

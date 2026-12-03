import "server-only";

import { and, count, desc, eq, gte, inArray, isNotNull, lte, sql } from "drizzle-orm";

import { db } from "@/db";
import { countries, cvSubmissions, organizations, workerCheckins } from "@/db/schema";
import type { CheckinStatus } from "@/db/schema/worker-checkins";
import { ActionError } from "@/lib/actions";
import { absoluteUrl } from "@/lib/env";
import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";
import { audit } from "@/modules/audit";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { getSettings } from "@/modules/settings";
import { featureOn } from "@/modules/settings/feature-gate";
import { generateVerificationCode } from "@/modules/training/certificates";

/**
 * Safety check-ins after a worker flies (CV status "departed"): a check-in is due 7 and 30 days after departure.
 * Staff send the private link on WhatsApp (one click opens WhatsApp with the message and marks it sent); the worker
 * answers three yes / no questions and can write a message. Any "no" or a message is flagged "needs help" on the
 * Command Centre home until staff mark it handled. Only departures from the last 90 days get check-ins.
 */

export type CheckinRow = typeof workerCheckins.$inferSelect;
/** The days after travel when a check-in is made: Settings, Recruitment (7 and 30 by default). */
export async function checkinDays(): Promise<number[]> {
  const saved = await getSettings(["checkins.first_day", "checkins.second_day"]).catch(() => null);
  const first = Number(saved?.["checkins.first_day"] ?? 7);
  const second = Number(saved?.["checkins.second_day"] ?? 30);
  const days = [Number.isInteger(first) && first >= 1 && first <= 60 ? first : 7];
  if (Number.isInteger(second) && second > days[0] && second <= 180) days.push(second);
  return days;
}

/** "7 and 30 days" / "10 days" for page text. */
export function checkinDaysText(days: readonly number[]): string {
  const n = days.join(" and ");
  return days.length === 1 && days[0] === 1 ? "1 day" : `${n} days`;
}
const PERMISSION = "candidates.manage" as const;

function staffOnly(ctx: StaffContext): void {
  if (!staffCan(ctx, PERMISSION)) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
}

export function checkinPath(code: string): string {
  return `/checkin/${code}`;
}

/** Make the check-ins that are due (idempotent). Returns how many were created. */
export async function ensureCheckins(now: Date = new Date()): Promise<number> {
  if (!(await featureOn("ops.worker_checkins"))) return 0;
  let created = 0;
  for (const day of await checkinDays()) {
    const dueBefore = new Date(now.getTime() - day * 86_400_000);
    // Workers who travelled long before the check-in day was set are not contacted out of the blue.
    const oldest = new Date(now.getTime() - (day + 60) * 86_400_000);
    const rows = await db
      .select({ id: cvSubmissions.id })
      .from(cvSubmissions)
      .where(
        and(
          eq(cvSubmissions.status, "departed"),
          isNotNull(cvSubmissions.statusChangedAt),
          lte(cvSubmissions.statusChangedAt, dueBefore),
          gte(cvSubmissions.statusChangedAt, oldest),
          sql`not exists (select 1 from worker_checkins c where c.cv_submission_id = ${cvSubmissions.id} and c.day_mark = ${day})`,
        ),
      )
      .limit(500);
    for (const r of rows) {
      const inserted = await db.insert(workerCheckins).values({ cvSubmissionId: r.id, dayMark: day, code: generateVerificationCode() }).onConflictDoNothing().returning({ id: workerCheckins.id });
      created += inserted.length;
    }
  }
  if (created) logger.info("checkins: created", { created });
  return created;
}

export async function ensureCheckinsQuietly(): Promise<void> {
  try {
    await ensureCheckins();
  } catch (error) {
    logger.warn("checkins: creation failed", { error });
  }
}

export type CheckinListItem = CheckinRow & { name: string; phone: string; trade: string; country: string | null; employer: string | null; departedAt: Date | null; cvCode: string };

export async function listCheckins(ctx: StaffContext, statuses: CheckinStatus[]): Promise<CheckinListItem[]> {
  staffOnly(ctx);
  const rows = await db
    .select({
      c: workerCheckins,
      name: cvSubmissions.name,
      phone: cvSubmissions.phone,
      trade: cvSubmissions.tradeLabel,
      country: countries.name,
      employer: organizations.name,
      departedAt: cvSubmissions.statusChangedAt,
      cvCode: cvSubmissions.code,
    })
    .from(workerCheckins)
    .innerJoin(cvSubmissions, eq(cvSubmissions.id, workerCheckins.cvSubmissionId))
    .leftJoin(countries, eq(countries.code, cvSubmissions.preferredCountryCode))
    .leftJoin(organizations, eq(organizations.id, cvSubmissions.placedOrganizationId))
    .where(inArray(workerCheckins.status, statuses))
    .orderBy(desc(workerCheckins.updatedAt))
    .limit(300);
  return rows.map((r) => ({ ...r.c, name: r.name, phone: r.phone, trade: r.trade, country: r.country, employer: r.employer, departedAt: r.departedAt, cvCode: r.cvCode }));
}

export async function countCheckins(): Promise<Record<CheckinStatus, number>> {
  const rows = await db.select({ status: workerCheckins.status, n: count() }).from(workerCheckins).groupBy(workerCheckins.status);
  const out: Record<CheckinStatus, number> = { due: 0, sent: 0, answered: 0, needs_help: 0, handled: 0 };
  for (const r of rows) out[r.status] = r.n;
  return out;
}

/** The WhatsApp message with the private link (also used when the WhatsApp Business API is connected). */
export function checkinMessage(name: string, day: number, code: string): string {
  return `Hello ${name.trim().split(/\s+/)[0]}, this is Venkat Sai. It has been ${day} days since you travelled. Please tell us you are safe and everything is fine (3 quick questions): ${absoluteUrl(checkinPath(code))}`;
}

/** One click on "Send on WhatsApp": mark as sent and return the wa.me link. */
export async function markCheckinSent(ctx: StaffContext, id: string): Promise<string> {
  staffOnly(ctx);
  const [row] = await db
    .select({ c: workerCheckins, name: cvSubmissions.name, phone: cvSubmissions.phone })
    .from(workerCheckins)
    .innerJoin(cvSubmissions, eq(cvSubmissions.id, workerCheckins.cvSubmissionId))
    .where(eq(workerCheckins.id, id))
    .limit(1);
  if (!row) throw new ActionError("Check-in not found.", { code: "not_found" });
  if (row.c.status === "due") await db.update(workerCheckins).set({ status: "sent", sentAt: new Date(), updatedAt: new Date() }).where(eq(workerCheckins.id, id));
  return `https://wa.me/${row.phone.replace(/[^\d]/g, "")}?text=${encodeURIComponent(checkinMessage(row.name, row.c.dayMark, row.c.code))}`;
}

export async function handleCheckin(ctx: StaffContext, id: string, note: string): Promise<void> {
  staffOnly(ctx);
  const [row] = await db
    .update(workerCheckins)
    .set({ status: "handled", handledAt: new Date(), handledByUserId: ctx.user.id, staffNote: note, updatedAt: new Date() })
    .where(and(eq(workerCheckins.id, id), eq(workerCheckins.status, "needs_help")))
    .returning({ id: workerCheckins.id });
  if (!row) throw new ActionError("Only a check-in that needs help can be marked handled.", { code: "invalid_state" });
  await audit({ action: "worker_checkin.handled", entityType: "worker_checkin", entityId: id, actorUserId: ctx.user.id });
}

export type PublicCheckin = { code: string; firstName: string; dayMark: number; answered: boolean };

export async function getPublicCheckin(code: string): Promise<PublicCheckin | null> {
  if (!/^[0-9A-Z]{12}$/.test(code)) return null;
  const [row] = await db
    .select({ c: workerCheckins, name: cvSubmissions.name })
    .from(workerCheckins)
    .innerJoin(cvSubmissions, eq(cvSubmissions.id, workerCheckins.cvSubmissionId))
    .where(eq(workerCheckins.code, code))
    .limit(1);
  if (!row) return null;
  return { code: row.c.code, firstName: row.name.trim().split(/\s+/)[0] ?? row.name, dayMark: row.c.dayMark, answered: row.c.answeredAt !== null };
}

/** The worker answers. Any "no" or a message means "needs help". Answers can be updated (e.g. to add a message). */
export async function answerCheckin(code: string, input: { reachedSafely: boolean; paidOnTime: boolean; treatedWell: boolean; message?: string }, meta: { ipHash: string | null }): Promise<{ needsHelp: boolean }> {
  if (!(await rateLimit(`checkin:${meta.ipHash ?? "unknown"}`, 20, 3600)).allowed) throw new ActionError("Too many tries. Please message us on WhatsApp.", { code: "rate_limited" });
  const needsHelp = !input.reachedSafely || !input.paidOnTime || !input.treatedWell || Boolean(input.message?.trim());
  const now = new Date();
  const [row] = await db
    .update(workerCheckins)
    .set({
      reachedSafely: input.reachedSafely,
      paidOnTime: input.paidOnTime,
      treatedWell: input.treatedWell,
      message: input.message?.trim() || null,
      answeredAt: now,
      status: needsHelp ? "needs_help" : "answered",
      handledAt: null,
      updatedAt: now,
    })
    .where(eq(workerCheckins.code, code))
    .returning({ id: workerCheckins.id });
  if (!row) throw new ActionError("This link does not work. Please message us on WhatsApp.", { code: "not_found" });
  await audit({ action: "worker_checkin.answered", entityType: "worker_checkin", entityId: row.id, actorType: "anonymous", metadata: { needsHelp } });
  return { needsHelp };
}

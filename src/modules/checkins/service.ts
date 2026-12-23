import "server-only";

import { and, count, desc, eq, gte, inArray, isNotNull, isNull, lte, sql } from "drizzle-orm";

import { db } from "@/db";
import { countries, cvSubmissions, organizations, workerCheckins } from "@/db/schema";
import type { CareCheckinKind, CheckinStatus } from "@/db/schema/worker-checkins";
import { ActionError } from "@/lib/actions";
import { absoluteUrl } from "@/lib/env";
import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";
import { audit } from "@/modules/audit";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { getSettings } from "@/modules/settings";
import { featureOn } from "@/modules/settings/feature-gate";
import { generateVerificationCode } from "@/modules/training/certificates";

import { careSchedule, checkinQuestionsNow, type CheckinSlot } from "./care";
import { checkinPath, type CheckinKindFilter, type CheckinQuestion } from "./labels";
import { CHECKIN_CODE, pickAnswers } from "./schemas";

/**
 * Safety check-ins after a worker flies (CV status "departed"): a check-in is due 7 and 30 days after departure
 * (classic), or, with care after flying on (care.ts), after arrival and at month 1, 3 and 6.
 * Staff send the private link on WhatsApp (one click opens WhatsApp with the message and marks it sent); the worker
 * answers three yes / no questions and can write a message. Any "no" or a message is flagged "needs help" on the
 * Command Centre home until staff mark it handled. Only departures from the last 90 days get check-ins.
 */

export type CheckinRow = typeof workerCheckins.$inferSelect;
/** The classic check-in days: Settings, Recruitment (7 and 30 by default). */
async function classicCheckinDays(): Promise<number[]> {
  const saved = await getSettings(["checkins.first_day", "checkins.second_day"]).catch(() => null);
  const first = Number(saved?.["checkins.first_day"] ?? 7);
  const second = Number(saved?.["checkins.second_day"] ?? 30);
  const days = [Number.isInteger(first) && first >= 1 && first <= 60 ? first : 7];
  if (Number.isInteger(second) && second > days[0] && second <= 180) days.push(second);
  return days;
}

/** The check-ins made after travel: the care kinds while care after flying is on, otherwise the classic days. */
export async function checkinSchedule(): Promise<CheckinSlot[]> {
  if (await featureOn("care.after_flying")) return careSchedule();
  return (await classicCheckinDays()).map((day) => ({ kind: null, day }));
}

/** The days after travel when a check-in is made (care or classic, as checkinSchedule). */
export async function checkinDays(): Promise<number[]> {
  return (await checkinSchedule()).map((slot) => slot.day);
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

/** Make the check-ins that are due (idempotent). Returns how many were created. */
export async function ensureCheckins(now: Date = new Date()): Promise<number> {
  if (!(await featureOn("ops.worker_checkins"))) return 0;
  let created = 0;
  for (const { kind, day } of await checkinSchedule()) {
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
          // A care kind whose day equals an existing check-in's day counts as made (unique cv + day).
          kind
            ? sql`not exists (select 1 from worker_checkins c where c.cv_submission_id = ${cvSubmissions.id} and (c.day_mark = ${day} or c.kind = ${kind}))`
            : sql`not exists (select 1 from worker_checkins c where c.cv_submission_id = ${cvSubmissions.id} and c.day_mark = ${day})`,
        ),
      )
      .limit(500);
    for (const r of rows) {
      const inserted = await db.insert(workerCheckins).values({ cvSubmissionId: r.id, dayMark: day, kind, code: generateVerificationCode() }).onConflictDoNothing().returning({ id: workerCheckins.id });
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

/** All check-ins, the classic ones (no kind) or one care kind (admin filter). */
function kindCondition(kind: CheckinKindFilter) {
  if (kind === "all") return undefined;
  return kind === "classic" ? isNull(workerCheckins.kind) : eq(workerCheckins.kind, kind);
}

export async function listCheckins(ctx: StaffContext, statuses: CheckinStatus[], kind: CheckinKindFilter = "all"): Promise<CheckinListItem[]> {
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
    .where(and(inArray(workerCheckins.status, statuses), kindCondition(kind)))
    .orderBy(desc(workerCheckins.updatedAt))
    .limit(300);
  return rows.map((r) => ({ ...r.c, name: r.name, phone: r.phone, trade: r.trade, country: r.country, employer: r.employer, departedAt: r.departedAt, cvCode: r.cvCode }));
}

export async function countCheckins(kind: CheckinKindFilter = "all"): Promise<Record<CheckinStatus, number>> {
  const rows = await db.select({ status: workerCheckins.status, n: count() }).from(workerCheckins).where(kindCondition(kind)).groupBy(workerCheckins.status);
  const out: Record<CheckinStatus, number> = { due: 0, sent: 0, answered: 0, needs_help: 0, handled: 0 };
  for (const r of rows) out[r.status] = r.n;
  return out;
}

const CARE_MESSAGE: Record<CareCheckinKind, string> = {
  arrival: "We hope you reached safely. Please tell us you are safe and your stay is OK (a few quick questions)",
  month_1: "It has been about 1 month since you travelled. Please tell us how you are, including your stay and salary (a few quick questions)",
  month_3: "It has been about 3 months since you travelled. Please tell us how you are, including your stay and salary (a few quick questions)",
  month_6: "It has been about 6 months since you travelled. Please tell us how you are, including your stay and salary (a few quick questions)",
};

/**
 * The WhatsApp message with the private link (also used when the WhatsApp Business API is connected): the classic
 * text, or the care kind's own text (pass the kind only while care after flying is on).
 */
export function checkinMessage(name: string, day: number, code: string, kind: CareCheckinKind | null = null): string {
  const hello = `Hello ${name.trim().split(/\s+/)[0]}, this is Venkat Sai.`;
  const url = absoluteUrl(checkinPath(code));
  if (kind) return `${hello} ${CARE_MESSAGE[kind]}: ${url}`;
  return `${hello} It has been ${day} days since you travelled. Please tell us you are safe and everything is fine (3 quick questions): ${url}`;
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
  const { kind } = await checkinQuestionsNow(row.c.kind);
  return `https://wa.me/${row.phone.replace(/[^\d]/g, "")}?text=${encodeURIComponent(checkinMessage(row.name, row.c.dayMark, row.c.code, kind))}`;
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

/**
 * The check-in page: first name, day, and (care after flying) the kind and questions it asks now, and the CV's country
 * for the embassy links. `kind` is null for a classic check-in and for every check-in while care after flying is off.
 */
export type PublicCheckin = { code: string; firstName: string; dayMark: number; answered: boolean; kind: CareCheckinKind | null; questions: CheckinQuestion[]; countryCode: string | null };

export async function getPublicCheckin(code: string): Promise<PublicCheckin | null> {
  if (!CHECKIN_CODE.test(code)) return null;
  const [row] = await db
    .select({ c: workerCheckins, name: cvSubmissions.name, countryCode: cvSubmissions.preferredCountryCode })
    .from(workerCheckins)
    .innerJoin(cvSubmissions, eq(cvSubmissions.id, workerCheckins.cvSubmissionId))
    .where(eq(workerCheckins.code, code))
    .limit(1);
  if (!row) return null;
  const { kind, questions } = await checkinQuestionsNow(row.c.kind);
  return { code: row.c.code, firstName: row.name.trim().split(/\s+/)[0] ?? row.name, dayMark: row.c.dayMark, answered: row.c.answeredAt !== null, kind, questions, countryCode: row.countryCode };
}

/**
 * The worker answers the questions this check-in asks now (classic: three; care: by kind, see labels.ts); questions
 * it does not ask are stored as empty. Any "no" or a message means "needs help". Answers can be updated (e.g. to add
 * a message).
 */
export async function answerCheckin(code: string, input: { answers: Partial<Record<CheckinQuestion, "yes" | "no">>; message?: string }, meta: { ipHash: string | null }): Promise<{ needsHelp: boolean }> {
  if (!(await rateLimit(`checkin:${meta.ipHash ?? "unknown"}`, 20, 3600)).allowed) throw new ActionError("Too many tries. Please message us on WhatsApp.", { code: "rate_limited" });
  const notFound = new ActionError("This link does not work. Please message us on WhatsApp.", { code: "not_found" });
  const [found] = await db.select({ id: workerCheckins.id, kind: workerCheckins.kind }).from(workerCheckins).where(eq(workerCheckins.code, code)).limit(1);
  if (!found) throw notFound;
  const answers = pickAnswers((await checkinQuestionsNow(found.kind)).questions, input.answers);
  if (!answers) throw new ActionError("Please answer every question.", { code: "invalid_input" });
  const message = input.message?.trim() || null;
  const needsHelp = Object.values(answers).some((value) => value === false) || Boolean(message);
  const now = new Date();
  const [row] = await db
    .update(workerCheckins)
    .set({
      ...answers,
      message,
      answeredAt: now,
      status: needsHelp ? "needs_help" : "answered",
      handledAt: null,
      updatedAt: now,
    })
    .where(eq(workerCheckins.id, found.id))
    .returning({ id: workerCheckins.id });
  if (!row) throw notFound;
  await audit({ action: "worker_checkin.answered", entityType: "worker_checkin", entityId: row.id, actorType: "anonymous", metadata: { needsHelp } });
  return { needsHelp };
}

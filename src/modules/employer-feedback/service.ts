import "server-only";

import { and, count, desc, eq, gte, inArray, isNotNull, lte, sql } from "drizzle-orm";

import { db } from "@/db";
import { countries, cvSubmissions, employerFeedback, organizations } from "@/db/schema";
import type { EmployerFeedbackStatus } from "@/db/schema/employer-feedback";
import { ActionError } from "@/lib/actions";
import { absoluteUrl } from "@/lib/env";
import { logger } from "@/lib/logger";
import { rateLimit } from "@/lib/rate-limit";
import { audit } from "@/modules/audit";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { getSetting } from "@/modules/settings";
import { featureOn } from "@/modules/settings/feature-gate";
import { generateVerificationCode } from "@/modules/training/certificates";

/**
 * Employer feedback on placed workers: a request per placement some days after travel (Settings, Recruitment: 90 by
 * default), a private link for the employer, and the answers as a verified work history on the CV.
 */

export type FeedbackRow = typeof employerFeedback.$inferSelect;
const PERMISSION = "candidates.manage" as const;

function staffOnly(ctx: StaffContext): void {
  if (!staffCan(ctx, PERMISSION)) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
}

export function feedbackPath(code: string): string {
  return `/feedback/${code}`;
}

/** Days after travel when the employer is asked (30 to 365; 90 by default). */
export async function feedbackAfterDays(): Promise<number> {
  const v = Number(await getSetting("employer_feedback.after_days").catch(() => 90));
  return Number.isInteger(v) && v >= 30 && v <= 365 ? v : 90;
}

/** Make the requests that are due (idempotent). Returns how many were created. */
export async function ensureFeedbackRequests(now: Date = new Date()): Promise<number> {
  if (!(await featureOn("ops.employer_feedback"))) return 0;
  const days = await feedbackAfterDays();
  const dueBefore = new Date(now.getTime() - days * 86_400_000);
  // Placements from long before the feature was switched on are not asked about out of the blue.
  const oldest = new Date(now.getTime() - (days + 120) * 86_400_000);
  const rows = await db
    .select({ id: cvSubmissions.id })
    .from(cvSubmissions)
    .where(
      and(
        eq(cvSubmissions.status, "departed"),
        isNotNull(cvSubmissions.statusChangedAt),
        lte(cvSubmissions.statusChangedAt, dueBefore),
        gte(cvSubmissions.statusChangedAt, oldest),
        sql`not exists (select 1 from employer_feedback f where f.cv_submission_id = ${cvSubmissions.id})`,
      ),
    )
    .limit(500);
  let created = 0;
  for (const r of rows) {
    const inserted = await db.insert(employerFeedback).values({ cvSubmissionId: r.id, code: generateVerificationCode() }).onConflictDoNothing().returning({ id: employerFeedback.id });
    created += inserted.length;
  }
  if (created) logger.info("employer feedback: created", { created });
  return created;
}

export async function ensureFeedbackQuietly(): Promise<void> {
  try {
    await ensureFeedbackRequests();
  } catch (error) {
    logger.warn("employer feedback: creation failed", { error });
  }
}

export type FeedbackListItem = FeedbackRow & { name: string; trade: string; country: string | null; employer: string | null; departedAt: Date | null; cvCode: string };

export async function listFeedback(ctx: StaffContext, statuses: EmployerFeedbackStatus[]): Promise<FeedbackListItem[]> {
  staffOnly(ctx);
  const rows = await db
    .select({
      f: employerFeedback,
      name: cvSubmissions.name,
      trade: cvSubmissions.tradeLabel,
      country: countries.name,
      employer: organizations.name,
      departedAt: cvSubmissions.statusChangedAt,
      cvCode: cvSubmissions.code,
    })
    .from(employerFeedback)
    .innerJoin(cvSubmissions, eq(cvSubmissions.id, employerFeedback.cvSubmissionId))
    .leftJoin(countries, eq(countries.code, cvSubmissions.preferredCountryCode))
    .leftJoin(organizations, eq(organizations.id, cvSubmissions.placedOrganizationId))
    .where(inArray(employerFeedback.status, statuses))
    .orderBy(desc(employerFeedback.updatedAt))
    .limit(300);
  return rows.map((r) => ({ ...r.f, name: r.name, trade: r.trade, country: r.country, employer: r.employer, departedAt: r.departedAt, cvCode: r.cvCode }));
}

export async function countFeedback(): Promise<Record<EmployerFeedbackStatus, number>> {
  const rows = await db.select({ status: employerFeedback.status, n: count() }).from(employerFeedback).groupBy(employerFeedback.status);
  const out: Record<EmployerFeedbackStatus, number> = { due: 0, sent: 0, answered: 0 };
  for (const r of rows) out[r.status] = r.n;
  return out;
}

/** The message staff send to the employer with the private link (same words for every placement). */
export function feedbackMessage(workerName: string, trade: string, code: string): string {
  return `Hello, this is Venkat Sai Global. ${workerName.trim()} (${trade.trim()}) joined your team a few months ago through us. Could you rate their work? It takes one minute and helps us send you the right people: ${absoluteUrl(feedbackPath(code))}`;
}

/** Staff copy the link: marks the request as sent and returns the link. */
export async function markFeedbackSent(ctx: StaffContext, id: string): Promise<{ url: string; message: string }> {
  staffOnly(ctx);
  const [row] = await db
    .select({ f: employerFeedback, name: cvSubmissions.name, trade: cvSubmissions.tradeLabel })
    .from(employerFeedback)
    .innerJoin(cvSubmissions, eq(cvSubmissions.id, employerFeedback.cvSubmissionId))
    .where(eq(employerFeedback.id, id))
    .limit(1);
  if (!row) throw new ActionError("Feedback request not found.", { code: "not_found" });
  if (row.f.status === "due") await db.update(employerFeedback).set({ status: "sent", sentAt: new Date(), updatedAt: new Date() }).where(eq(employerFeedback.id, id));
  return { url: absoluteUrl(feedbackPath(row.f.code)), message: feedbackMessage(row.name, row.trade, row.f.code) };
}

export type PublicFeedback = { code: string; workerName: string; trade: string; answered: boolean };

export async function getPublicFeedback(code: string): Promise<PublicFeedback | null> {
  if (!/^[0-9A-Z]{12}$/.test(code)) return null;
  const [row] = await db
    .select({ f: employerFeedback, name: cvSubmissions.name, trade: cvSubmissions.tradeLabel })
    .from(employerFeedback)
    .innerJoin(cvSubmissions, eq(cvSubmissions.id, employerFeedback.cvSubmissionId))
    .where(eq(employerFeedback.code, code))
    .limit(1);
  if (!row) return null;
  return { code: row.f.code, workerName: row.name, trade: row.trade, answered: row.f.answeredAt !== null };
}

export type FeedbackAnswer = { workQuality: number; conduct: number; wouldRehire: boolean; comments?: string; respondentName?: string; respondentRole?: string };

/** The employer answers (once; a second answer replaces the first while the link is open). */
export async function answerFeedback(code: string, input: FeedbackAnswer, meta: { ipHash: string | null }): Promise<void> {
  if (!(await rateLimit(`employer-feedback:${meta.ipHash ?? "unknown"}`, 20, 3600)).allowed) throw new ActionError("Too many tries. Please try again later.", { code: "rate_limited" });
  const now = new Date();
  const [row] = await db
    .update(employerFeedback)
    .set({
      workQuality: input.workQuality,
      conduct: input.conduct,
      wouldRehire: input.wouldRehire,
      comments: input.comments?.trim() || null,
      respondentName: input.respondentName?.trim() || null,
      respondentRole: input.respondentRole?.trim() || null,
      status: "answered",
      answeredAt: now,
      updatedAt: now,
    })
    .where(eq(employerFeedback.code, code))
    .returning({ id: employerFeedback.id });
  if (!row) throw new ActionError("This link does not work. Please contact Venkat Sai Global.", { code: "not_found" });
  await audit({ action: "employer_feedback.answered", entityType: "employer_feedback", entityId: row.id, actorType: "anonymous", metadata: { workQuality: input.workQuality, conduct: input.conduct, wouldRehire: input.wouldRehire } });
}

/** Answered feedback for one CV (verified work history on the CV page). */
export async function feedbackForCv(cvSubmissionId: string): Promise<FeedbackRow | null> {
  const [row] = await db
    .select()
    .from(employerFeedback)
    .where(and(eq(employerFeedback.cvSubmissionId, cvSubmissionId), eq(employerFeedback.status, "answered")))
    .limit(1);
  return row ?? null;
}

import "server-only";

import { and, count, desc, eq, ilike, ne, or, sql, type SQL } from "drizzle-orm";

import { verifiedPhone } from "@/app/talent/_lib/dashboard-queries";
import { db } from "@/db";
import { cvSubmissions, referralAttributions, referrers, users, workerCheckins } from "@/db/schema";
import type { CvSubmissionStatus } from "@/db/schema/cv-submissions";
import type { ReferralOutcome } from "@/db/schema/referral-attributions";
import type { ReferrerSource, ReferrerStatus } from "@/db/schema/referrals";
import type { Locale } from "@/i18n/config";
import { ActionError } from "@/lib/actions";
import { env } from "@/lib/env";
import { paginated, type PageQuery, type Paginated } from "@/lib/http";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import type { SessionUser } from "@/modules/identity/session";
import { partnerMoneyReportHref } from "@/modules/partner-trust/links";
import { featureOn, linkAllowed } from "@/modules/settings/feature-gate";

import { countedThisMonth, monthlyLimit } from "./attribute";
import { toWorkerReferralItem, WORKER_FRIENDS_LIMIT, type WorkerReferralView } from "./attribution";
import { referrerFirstName, type NotCountedOutcome, type ReferralFilters } from "./schemas";
import { referralShareUrl } from "./service";

/**
 * Refer a friend for workers: reads. Workers reach their list only through the account's VERIFIED phone or their
 * private check-in code, and see counted friends only (first name, plain stage, applied date). Staff reads need
 * candidates.manage and show no phone numbers.
 */

const CHECKIN_CODE = /^[0-9A-Z]{12}$/;

// ---------------------------------------------------------------------------
// Workers
// ---------------------------------------------------------------------------

/** The referral link and counted friends of the referrer with this number (no link yet: an empty view). */
export async function workerReferralsForPhone(phone: string): Promise<WorkerReferralView> {
  const [referrer, limit] = await Promise.all([
    db
      .select({ id: referrers.id, code: referrers.code, status: referrers.status })
      .from(referrers)
      .where(eq(referrers.phone, phone))
      .limit(1)
      .then((rows) => rows[0] ?? null),
    monthlyLimit(),
  ]);
  if (!referrer) return { link: null, items: [], counts: { applied: 0, placed: 0, thisMonth: 0 }, monthlyLimit: limit };
  // Counted friends are the CVs that keep the code (CVs referred before attribution existed included).
  const [rows, totals, thisMonth] = await Promise.all([
    db
      .select({ name: cvSubmissions.name, status: cvSubmissions.status, createdAt: cvSubmissions.createdAt })
      .from(cvSubmissions)
      .where(eq(cvSubmissions.referralCode, referrer.code))
      .orderBy(desc(cvSubmissions.createdAt), desc(cvSubmissions.id))
      .limit(WORKER_FRIENDS_LIMIT),
    db
      .select({ applied: count(), placed: sql<number>`count(*) filter (where ${cvSubmissions.status} = 'departed')`.mapWith(Number) })
      .from(cvSubmissions)
      .where(eq(cvSubmissions.referralCode, referrer.code)),
    countedThisMonth(referrer.id, db),
  ]);
  const zone = env().DEFAULT_TIMEZONE;
  return {
    link: { code: referrer.code, url: referralShareUrl(referrer.code), active: referrer.status === "active" },
    items: rows.map((r) => toWorkerReferralItem(r, zone)),
    counts: { applied: totals[0]?.applied ?? 0, placed: totals[0]?.placed ?? 0, thisMonth },
    monthlyLimit: limit,
  };
}

/** People Portal: the signed-in worker's view, or null without a verified phone. */
export async function getOwnWorkerReferrals(user: Pick<SessionUser, "phone" | "phoneVerifiedAt">): Promise<WorkerReferralView | null> {
  const phone = verifiedPhone(user);
  return phone ? workerReferralsForPhone(phone) : null;
}

export type CheckinReferrals = { code: string; firstName: string; view: WorkerReferralView };

/** Check-in refer page: the worker behind a private check-in code (null for an unknown code). */
export async function getCheckinReferrals(rawCode: string): Promise<CheckinReferrals | null> {
  const code = rawCode.trim().toUpperCase();
  if (!CHECKIN_CODE.test(code)) return null;
  const [cv] = await db
    .select({ name: cvSubmissions.name, phone: cvSubmissions.phone })
    .from(workerCheckins)
    .innerJoin(cvSubmissions, eq(cvSubmissions.id, workerCheckins.cvSubmissionId))
    .where(eq(workerCheckins.code, code))
    .limit(1);
  if (!cv) return null;
  return { code, firstName: referrerFirstName(cv.name), view: await workerReferralsForPhone(cv.phone) };
}

/** People Portal home card: whether the worker has a link and how many friends counted (null without a verified phone). */
export async function workerReferralHomeSummary(user: Pick<SessionUser, "phone" | "phoneVerifiedAt">): Promise<{ hasLink: boolean; applied: number } | null> {
  const phone = verifiedPhone(user);
  if (!phone) return null;
  const [referrer] = await db.select({ code: referrers.code }).from(referrers).where(eq(referrers.phone, phone)).limit(1);
  if (!referrer) return { hasLink: false, applied: 0 };
  const [row] = await db.select({ value: count() }).from(cvSubmissions).where(eq(cvSubmissions.referralCode, referrer.code));
  return { hasLink: true, applied: row?.value ?? 0 };
}

/**
 * The safety links under both worker refer pages, each only while its page is on: "How to stay safe" and the public
 * report form for a sourcing partner or agent who asked for money (site.staff_check and ops.partner_trust).
 */
export async function workerReferSafetyLinks(locale: Locale): Promise<{ safeLink: string | null; moneyLink: string | null }> {
  const moneyHref = partnerMoneyReportHref(locale);
  const [safe, money, partnerTrust] = await Promise.all([linkAllowed("/safe-recruitment"), linkAllowed(moneyHref), featureOn("ops.partner_trust")]);
  return { safeLink: safe ? "/safe-recruitment" : null, moneyLink: money && partnerTrust ? moneyHref : null };
}

// ---------------------------------------------------------------------------
// Staff (candidates.manage)
// ---------------------------------------------------------------------------

function assertCanManage(ctx: StaffContext): void {
  if (!staffCan(ctx, "candidates.manage")) throw new ActionError("You do not have permission to do this.", { code: "forbidden" });
}

export type CvReferralCardData = {
  /** Who referred this CV and what it counted for; `legacy` = referred before attribution existed (counted). */
  referredBy: {
    referrerId: string;
    name: string;
    code: string;
    source: ReferrerSource;
    status: ReferrerStatus;
    outcome: ReferralOutcome;
    byStaff: boolean;
    decidedByName: string | null;
    legacy: boolean;
  } | null;
  /** This worker's own referral link, when they have one. */
  referrals: { referrerId: string; code: string; counted: number; thisMonth: number; notCounted: number } | null;
};

/** "Who referred whom" on the CV page. Null when the CV is unknown or neither side applies. No phone numbers. */
export async function getCvReferralCard(ctx: StaffContext, cvSubmissionId: string): Promise<CvReferralCardData | null> {
  assertCanManage(ctx);
  const [cv] = await db.select({ phone: cvSubmissions.phone, referralCode: cvSubmissions.referralCode }).from(cvSubmissions).where(eq(cvSubmissions.id, cvSubmissionId)).limit(1);
  if (!cv) return null;
  const referrerCols = { referrerId: referrers.id, name: referrers.name, code: referrers.code, source: referrers.source, status: referrers.status };
  const [attributed, own] = await Promise.all([
    db
      .select({ ...referrerCols, outcome: referralAttributions.outcome, byStaff: referralAttributions.byStaff, decidedByName: users.displayName })
      .from(referralAttributions)
      .innerJoin(referrers, eq(referrers.id, referralAttributions.referrerId))
      .leftJoin(users, eq(users.id, referralAttributions.decidedByUserId))
      .where(eq(referralAttributions.cvSubmissionId, cvSubmissionId))
      .limit(1)
      .then((rows) => rows[0] ?? null),
    db
      .select({ referrerId: referrers.id, code: referrers.code })
      .from(referrers)
      .where(eq(referrers.phone, cv.phone))
      .limit(1)
      .then((rows) => rows[0] ?? null),
  ]);

  let referredBy: CvReferralCardData["referredBy"] = null;
  if (attributed) {
    referredBy = { ...attributed, decidedByName: attributed.decidedByName ?? null, legacy: false };
  } else if (cv.referralCode) {
    const [legacy] = await db.select(referrerCols).from(referrers).where(eq(referrers.code, cv.referralCode)).limit(1);
    if (legacy) referredBy = { ...legacy, outcome: "counted", byStaff: false, decidedByName: null, legacy: true };
  }

  let referrals: CvReferralCardData["referrals"] = null;
  if (own) {
    const [[counted], [notCounted], thisMonth] = await Promise.all([
      db.select({ value: count() }).from(cvSubmissions).where(eq(cvSubmissions.referralCode, own.code)),
      db
        .select({ value: count() })
        .from(referralAttributions)
        .where(and(eq(referralAttributions.referrerId, own.referrerId), ne(referralAttributions.outcome, "counted"))),
      countedThisMonth(own.referrerId, db),
    ]);
    referrals = { referrerId: own.referrerId, code: own.code, counted: counted?.value ?? 0, thisMonth, notCounted: notCounted?.value ?? 0 };
  }
  return referredBy || referrals ? { referredBy, referrals } : null;
}

export type NotCountedItem = {
  /** Attribution row id. */
  id: string;
  cvSubmissionId: string;
  /** CV reference (VSG-CV-000123). */
  cvCode: string;
  name: string;
  tradeLabel: string;
  cvStatus: CvSubmissionStatus;
  outcome: NotCountedOutcome;
  createdAt: Date;
  referrer: { id: string; name: string; code: string; status: ReferrerStatus };
};

function likePattern(q: string): string {
  return `%${q.trim().replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
}

function notCountedConditions(filters: Pick<ReferralFilters, "outcome" | "referrer" | "q">): SQL {
  const where: SQL[] = [ne(referralAttributions.outcome, "counted")];
  if (filters.outcome) where.push(eq(referralAttributions.outcome, filters.outcome));
  if (filters.referrer) where.push(eq(referralAttributions.referrerId, filters.referrer));
  if (filters.q) {
    const p = likePattern(filters.q);
    where.push(or(ilike(cvSubmissions.name, p), ilike(cvSubmissions.code, p), ilike(cvSubmissions.tradeLabel, p), ilike(referrers.name, p), ilike(referrers.code, p))!);
  }
  return and(...where)!;
}

/** CVs that came with a referral code but did not count, newest first (candidates.manage). No phone numbers. */
export async function listNotCountedReferrals(ctx: StaffContext, filters: ReferralFilters, page: PageQuery): Promise<Paginated<NotCountedItem>> {
  assertCanManage(ctx);
  const condition = notCountedConditions(filters);
  const [rows, totals] = await Promise.all([
    db
      .select({
        id: referralAttributions.id,
        cvSubmissionId: cvSubmissions.id,
        cvCode: cvSubmissions.code,
        name: cvSubmissions.name,
        tradeLabel: cvSubmissions.tradeLabel,
        cvStatus: cvSubmissions.status,
        outcome: referralAttributions.outcome,
        createdAt: referralAttributions.createdAt,
        referrerId: referrers.id,
        referrerName: referrers.name,
        referrerCode: referrers.code,
        referrerStatus: referrers.status,
      })
      .from(referralAttributions)
      .innerJoin(cvSubmissions, eq(cvSubmissions.id, referralAttributions.cvSubmissionId))
      .innerJoin(referrers, eq(referrers.id, referralAttributions.referrerId))
      .where(condition)
      .orderBy(desc(referralAttributions.createdAt), desc(referralAttributions.id))
      .limit(page.pageSize)
      .offset(page.offset),
    db
      .select({ value: count() })
      .from(referralAttributions)
      .innerJoin(cvSubmissions, eq(cvSubmissions.id, referralAttributions.cvSubmissionId))
      .innerJoin(referrers, eq(referrers.id, referralAttributions.referrerId))
      .where(condition),
  ]);
  const items = rows.flatMap((r): NotCountedItem[] =>
    r.outcome === "counted"
      ? []
      : [
          {
            id: r.id,
            cvSubmissionId: r.cvSubmissionId,
            cvCode: r.cvCode,
            name: r.name,
            tradeLabel: r.tradeLabel,
            cvStatus: r.cvStatus,
            outcome: r.outcome,
            createdAt: r.createdAt,
            referrer: { id: r.referrerId, name: r.referrerName, code: r.referrerCode, status: r.referrerStatus },
          },
        ],
  );
  return paginated(items, totals[0]?.value ?? 0, page);
}

import "server-only";

import { and, count, desc, eq, gte, sql, type SQL } from "drizzle-orm";

import { db } from "@/db";
import { callbackRequests, cvSubmissions, qrCampaignResults, qrCampaigns, qrCampaignVisits, slotBookings } from "@/db/schema";
import type { QrCampaignResultKind, QrCampaignRow } from "@/db/schema/qr-campaigns";
import { paginated, type PageQuery, type Paginated } from "@/lib/http";
import { forbidden } from "@/modules/commercial/errors";
import { staffCan, type StaffContext } from "@/modules/identity/authz";
import { todayInZone } from "@/modules/training/rules";

import { QR_CAMPAIGNS_VIEW } from "./labels";
import type { CampaignListSearch } from "./schemas";
import { campaignCodeLocked } from "./service";

/**
 * Reads of the QR campaign tracker (content.view). Visits and results are counts; the results table names the CV,
 * booking or call-back by its reference code only, and the page links to it only for staff who may open it.
 */

export const CAMPAIGN_CHART_DAYS = 60;
export const CAMPAIGN_RESULTS_SHOWN = 100;

export type CampaignTotals = { qrVisits: number; linkVisits: number; cvs: number; bookings: number; callBacks: number };

export type CampaignListItem = Pick<QrCampaignRow, "id" | "code" | "name" | "kind" | "status" | "place" | "costMinor" | "costCurrency" | "createdAt"> &
  CampaignTotals & {
    /** Cost per CV in the campaign's own currency (minor units), or null without a cost or a CV. */
    costPerCvMinor: number | null;
  };

export type CampaignDailyVisits = { day: string; qr: number; link: number };

export type CampaignResultItem = {
  id: string;
  kind: QrCampaignResultKind;
  createdAt: Date;
  /** Reference code of the CV, booking or call-back; null once that record was erased. */
  code: string | null;
  /** Record id for the admin link (a booking links to its slot). */
  targetId: string | null;
};

export type CampaignDetail = {
  campaign: QrCampaignRow;
  totals: CampaignTotals;
  costPerCvMinor: number | null;
  daily: CampaignDailyVisits[];
  results: CampaignResultItem[];
  /** The short link has been opened or counted a result: the code can no longer change. */
  codeLocked: boolean;
};

function assertView(ctx: StaffContext): void {
  if (!staffCan(ctx, QR_CAMPAIGNS_VIEW)) throw forbidden();
}

function costPerCv(costMinor: number | null, cvs: number): number | null {
  return costMinor === null || cvs <= 0 ? null : Math.round(costMinor / cvs);
}

/** Visits per campaign and channel, and results per campaign and kind (one row per campaign). */
function totalsSubqueries() {
  const visits = db
    .select({
      campaignId: qrCampaignVisits.campaignId,
      qrVisits: sql<number>`coalesce(sum(${qrCampaignVisits.visits}) filter (where ${qrCampaignVisits.channel} = 'qr'), 0)::int`.as("qr_visits"),
      linkVisits: sql<number>`coalesce(sum(${qrCampaignVisits.visits}) filter (where ${qrCampaignVisits.channel} = 'link'), 0)::int`.as("link_visits"),
    })
    .from(qrCampaignVisits)
    .groupBy(qrCampaignVisits.campaignId)
    .as("v");
  const results = db
    .select({
      campaignId: qrCampaignResults.campaignId,
      cvs: sql<number>`(count(*) filter (where ${qrCampaignResults.kind} = 'cv'))::int`.as("cvs"),
      bookings: sql<number>`(count(*) filter (where ${qrCampaignResults.kind} = 'booking'))::int`.as("bookings"),
      callBacks: sql<number>`(count(*) filter (where ${qrCampaignResults.kind} = 'call_back'))::int`.as("call_backs"),
    })
    .from(qrCampaignResults)
    .groupBy(qrCampaignResults.campaignId)
    .as("r");
  return { visits, results };
}

/** Campaigns, newest first, with their visits and results. */
export async function listCampaigns(ctx: StaffContext, search: CampaignListSearch, page: PageQuery): Promise<Paginated<CampaignListItem>> {
  assertView(ctx);
  const filters: SQL[] = [];
  if (search.status) filters.push(eq(qrCampaigns.status, search.status));
  if (search.kind) filters.push(eq(qrCampaigns.kind, search.kind));
  const where = filters.length ? and(...filters) : undefined;
  const { visits, results } = totalsSubqueries();

  const [rows, [total]] = await Promise.all([
    db
      .select({
        id: qrCampaigns.id,
        code: qrCampaigns.code,
        name: qrCampaigns.name,
        kind: qrCampaigns.kind,
        status: qrCampaigns.status,
        place: qrCampaigns.place,
        costMinor: qrCampaigns.costMinor,
        costCurrency: qrCampaigns.costCurrency,
        createdAt: qrCampaigns.createdAt,
        qrVisits: sql<number>`coalesce(${visits.qrVisits}, 0)::int`,
        linkVisits: sql<number>`coalesce(${visits.linkVisits}, 0)::int`,
        cvs: sql<number>`coalesce(${results.cvs}, 0)::int`,
        bookings: sql<number>`coalesce(${results.bookings}, 0)::int`,
        callBacks: sql<number>`coalesce(${results.callBacks}, 0)::int`,
      })
      .from(qrCampaigns)
      .leftJoin(visits, eq(visits.campaignId, qrCampaigns.id))
      .leftJoin(results, eq(results.campaignId, qrCampaigns.id))
      .where(where)
      .orderBy(desc(qrCampaigns.createdAt), desc(qrCampaigns.id))
      .limit(page.pageSize)
      .offset(page.offset),
    db.select({ n: count() }).from(qrCampaigns).where(where),
  ]);
  const items = rows.map((row) => ({ ...row, costPerCvMinor: costPerCv(row.costMinor, row.cvs) }));
  return paginated(items, total?.n ?? 0, page);
}

/** One campaign without its counts (QR downloads, poster). */
export async function getCampaign(ctx: StaffContext, id: string): Promise<QrCampaignRow | null> {
  assertView(ctx);
  const [campaign] = await db.select().from(qrCampaigns).where(eq(qrCampaigns.id, id)).limit(1);
  return campaign ?? null;
}

/** Every day of the chart window (oldest first), zero where nothing was counted. */
function fillDays(rows: { day: string; channel: "qr" | "link"; visits: number }[], from: string, to: string): CampaignDailyVisits[] {
  const byDay = new Map<string, CampaignDailyVisits>();
  for (let t = Date.parse(`${from}T00:00:00.000Z`); t <= Date.parse(`${to}T00:00:00.000Z`); t += 86_400_000) {
    const day = new Date(t).toISOString().slice(0, 10);
    byDay.set(day, { day, qr: 0, link: 0 });
  }
  for (const row of rows) {
    const entry = byDay.get(row.day);
    if (entry) entry[row.channel] += row.visits;
  }
  return [...byDay.values()];
}

/** One campaign with its totals, the visits of the last CAMPAIGN_CHART_DAYS India days and the latest results. */
export async function getCampaignDetail(ctx: StaffContext, id: string): Promise<CampaignDetail | null> {
  const campaign = await getCampaign(ctx, id);
  if (!campaign) return null;

  const today = todayInZone("Asia/Kolkata");
  const from = new Date(Date.parse(`${today}T00:00:00.000Z`) - (CAMPAIGN_CHART_DAYS - 1) * 86_400_000).toISOString().slice(0, 10);
  const [visitTotals, resultTotals, dailyRows, results, codeLocked] = await Promise.all([
    db
      .select({ channel: qrCampaignVisits.channel, visits: sql<number>`coalesce(sum(${qrCampaignVisits.visits}), 0)::int` })
      .from(qrCampaignVisits)
      .where(eq(qrCampaignVisits.campaignId, id))
      .groupBy(qrCampaignVisits.channel),
    db.select({ kind: qrCampaignResults.kind, n: count() }).from(qrCampaignResults).where(eq(qrCampaignResults.campaignId, id)).groupBy(qrCampaignResults.kind),
    db
      .select({ day: qrCampaignVisits.day, channel: qrCampaignVisits.channel, visits: qrCampaignVisits.visits })
      .from(qrCampaignVisits)
      .where(and(eq(qrCampaignVisits.campaignId, id), gte(qrCampaignVisits.day, from))),
    db
      .select({
        id: qrCampaignResults.id,
        kind: qrCampaignResults.kind,
        createdAt: qrCampaignResults.createdAt,
        cvId: cvSubmissions.id,
        cvCode: cvSubmissions.code,
        slotId: slotBookings.slotId,
        bookingCode: slotBookings.code,
        callbackId: callbackRequests.id,
        callbackCode: callbackRequests.code,
      })
      .from(qrCampaignResults)
      .leftJoin(cvSubmissions, eq(cvSubmissions.id, qrCampaignResults.cvSubmissionId))
      .leftJoin(slotBookings, eq(slotBookings.id, qrCampaignResults.slotBookingId))
      .leftJoin(callbackRequests, eq(callbackRequests.id, qrCampaignResults.callbackRequestId))
      .where(eq(qrCampaignResults.campaignId, id))
      .orderBy(desc(qrCampaignResults.createdAt))
      .limit(CAMPAIGN_RESULTS_SHOWN),
    campaignCodeLocked(db, id),
  ]);

  const visitsBy = (channel: "qr" | "link") => visitTotals.find((v) => v.channel === channel)?.visits ?? 0;
  const resultsBy = (kind: QrCampaignResultKind) => resultTotals.find((r) => r.kind === kind)?.n ?? 0;
  const totals: CampaignTotals = { qrVisits: visitsBy("qr"), linkVisits: visitsBy("link"), cvs: resultsBy("cv"), bookings: resultsBy("booking"), callBacks: resultsBy("call_back") };

  return {
    campaign,
    totals,
    costPerCvMinor: costPerCv(campaign.costMinor, totals.cvs),
    daily: fillDays(dailyRows, from, today),
    results: results.map((r) => {
      const target = r.kind === "cv" ? { code: r.cvCode, targetId: r.cvId } : r.kind === "booking" ? { code: r.bookingCode, targetId: r.slotId } : { code: r.callbackCode, targetId: r.callbackId };
      return { id: r.id, kind: r.kind, createdAt: r.createdAt, ...target };
    }),
    codeLocked,
  };
}

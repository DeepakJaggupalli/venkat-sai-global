import "server-only";

import { and, asc, count, desc, gte, lt, lte } from "drizzle-orm";
import { z } from "zod";

import { db } from "@/db";
import { analyticsDailyMetrics, analyticsEvents, analyticsSessions } from "@/db/schema";
import type { XlsxCellValue } from "@/lib/xlsx-export";
import { assertRange, getAnalyticsRange, rangeBounds } from "@/modules/analytics/access";
import { EXPORT_DATASETS, RANGE_PRESETS, type ExportDataset } from "@/modules/analytics/schemas";

import { ANALYTICS_DATASET_LABELS } from "../centre";
import { EXPORT_FETCH_LIMIT, type ExportSheet } from "../http";

import { optionalDay } from "./filters";
import { ANALYTICS_EXPORT_HEADERS } from "./headers";

/**
 * Website analytics as an export centre list (exports.list_analytics under analytics.first_party; analytics.export, as
 * the analytics exports page). `dataset` picks daily figures (default), events or visits; `range`/`from`/`to` are
 * the dashboards' range (last 30 days by default, at most 400 days). Same columns as the analytics module's own CSV:
 * pseudonymous session ids only, never visitor or account ids, never form contents (events carry only the
 * properties the collector allows). Newest first, so the file's row cap drops the oldest rows.
 */

export const analyticsExportFiltersSchema = z.object({
  dataset: z.enum(EXPORT_DATASETS).default("daily_metrics"),
  range: z.enum(RANGE_PRESETS).optional(),
  from: optionalDay,
  to: optionalDay,
});
export type AnalyticsExportFilters = z.output<typeof analyticsExportFiltersSchema>;

type Row = Record<string, XlsxCellValue>;

const iso = (d: Date | null) => (d ? d.toISOString() : "");
const yesNo = (v: boolean | null) => (v === null ? "" : v ? "yes" : "no");

async function datasetRows(dataset: ExportDataset, range: { from: string; to: string; timeZone: string }): Promise<{ rows: Row[]; total: number }> {
  const { start, end } = rangeBounds(range.from, range.to, range.timeZone);
  if (dataset === "events") {
    const where = and(gte(analyticsEvents.occurredAt, start), lt(analyticsEvents.occurredAt, end));
    const [data, [total]] = await Promise.all([
      db
        .select({ occurredAt: analyticsEvents.occurredAt, name: analyticsEvents.name, source: analyticsEvents.source, path: analyticsEvents.path, props: analyticsEvents.props, sessionId: analyticsEvents.sessionId })
        .from(analyticsEvents)
        .where(where)
        .orderBy(desc(analyticsEvents.occurredAt))
        .limit(EXPORT_FETCH_LIMIT),
      db.select({ n: count() }).from(analyticsEvents).where(where),
    ]);
    const rows = data.map((r): Row => ({ occurred_at: iso(r.occurredAt), event: r.name, source: r.source, path: r.path, props: JSON.stringify(r.props), session_id: r.sessionId }));
    return { rows, total: total?.n ?? rows.length };
  }
  if (dataset === "sessions") {
    const s = analyticsSessions;
    const where = and(gte(s.startedAt, start), lt(s.startedAt, end));
    const [data, [total]] = await Promise.all([
      db
        .select({
          id: s.id,
          startedAt: s.startedAt,
          lastSeenAt: s.lastSeenAt,
          landingPath: s.landingPath,
          exitPath: s.exitPath,
          referrerDomain: s.referrerDomain,
          utmSource: s.utmSource,
          utmMedium: s.utmMedium,
          utmCampaign: s.utmCampaign,
          deviceType: s.deviceType,
          browser: s.browser,
          os: s.os,
          countryCode: s.countryCode,
          locale: s.locale,
          isNewVisitor: s.isNewVisitor,
          pageViews: s.pageViews,
          events: s.events,
          isBounce: s.isBounce,
          durationSeconds: s.durationSeconds,
          consentLevel: s.consentLevel,
        })
        .from(s)
        .where(where)
        .orderBy(desc(s.startedAt))
        .limit(EXPORT_FETCH_LIMIT),
      db.select({ n: count() }).from(s).where(where),
    ]);
    const rows = data.map(
      (r): Row => ({
        session_id: r.id,
        started_at: iso(r.startedAt),
        last_seen_at: iso(r.lastSeenAt),
        landing_path: r.landingPath,
        exit_path: r.exitPath,
        referrer_domain: r.referrerDomain,
        utm_source: r.utmSource,
        utm_medium: r.utmMedium,
        utm_campaign: r.utmCampaign,
        device_type: r.deviceType,
        browser: r.browser,
        os: r.os,
        country: r.countryCode,
        locale: r.locale,
        new_visitor: yesNo(r.isNewVisitor),
        page_views: r.pageViews,
        events: r.events,
        bounce: yesNo(r.isBounce),
        duration_seconds: r.durationSeconds,
        consent_level: r.consentLevel,
      }),
    );
    return { rows, total: total?.n ?? rows.length };
  }
  const m = analyticsDailyMetrics;
  const where = and(gte(m.date, range.from), lte(m.date, range.to));
  const [data, [total]] = await Promise.all([
    db.select().from(m).where(where).orderBy(desc(m.date), asc(m.metric), asc(m.dimension), asc(m.dimensionValue)).limit(EXPORT_FETCH_LIMIT),
    db.select({ n: count() }).from(m).where(where),
  ]);
  const rows = data.map((r): Row => ({ date: r.date, metric: r.metric, dimension: r.dimension, dimension_value: r.dimensionValue, value: r.value, computed_at: iso(r.computedAt) }));
  return { rows, total: total?.n ?? rows.length };
}

export async function analyticsExportSheet(filters: AnalyticsExportFilters): Promise<ExportSheet<Row>> {
  const range = getAnalyticsRange({ range: filters.range ?? (filters.from || filters.to ? "custom" : undefined), from: filters.from, to: filters.to });
  assertRange(range);
  const { rows, total } = await datasetRows(filters.dataset, range);
  return {
    title: `Website analytics: ${ANALYTICS_DATASET_LABELS[filters.dataset]}`,
    filters: [`${range.from} to ${range.to} (${range.timeZone})`, "Pseudonymous: no visitor or account ids"],
    filterValues: { dataset: filters.dataset, from: range.from, to: range.to },
    rows,
    total,
    columns: ANALYTICS_EXPORT_HEADERS[filters.dataset].map((header) => ({ header, value: (r: Row) => r[header] })),
  };
}

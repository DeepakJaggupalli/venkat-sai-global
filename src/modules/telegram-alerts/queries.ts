import "server-only";

import { and, count, desc, eq, sql } from "drizzle-orm";

import { db } from "@/db";
import { countries } from "@/db/schema";
import { TELEGRAM_ALERT_STATUSES, TELEGRAM_SUBSCRIBER_STATUSES, telegramAlertSends, telegramSubscribers, type TelegramAlertStatus, type TelegramSubscriberStatus } from "@/db/schema/telegram-alerts";

/**
 * Counts for the Telegram job alerts page. Never a chat id: only totals by status, by trade and by country of the
 * active subscribers, and the alerts of the last 24 hours.
 */

export type TelegramAlertsOverview = {
  byStatus: Record<TelegramSubscriberStatus, number>;
  /** Active subscribers per chosen trade; `anyTrade` = active subscribers who chose any trade. */
  byTrade: { trade: string; subscribers: number }[];
  anyTrade: number;
  byCountry: { code: string; name: string; subscribers: number }[];
  anyCountry: number;
  last24h: Record<TelegramAlertStatus, number>;
};

export async function loadTelegramAlertsOverview(): Promise<TelegramAlertsOverview> {
  const active = eq(telegramSubscribers.status, "active");
  const [statusRows, tradeRows, anyTradeRows, countryRows, anyCountryRows, sendRows] = await Promise.all([
    db.select({ status: telegramSubscribers.status, n: count() }).from(telegramSubscribers).groupBy(telegramSubscribers.status),
    db.execute<{ trade: string; n: number | string }>(sql`
      select t.trade, count(*) as n
      from ${telegramSubscribers} cross join unnest(${telegramSubscribers.trades}) as t(trade)
      where ${telegramSubscribers.status} = 'active'
      group by t.trade
      order by n desc, t.trade
      limit 200`),
    db.select({ n: count() }).from(telegramSubscribers).where(and(active, sql`cardinality(${telegramSubscribers.trades}) = 0`)),
    db.execute<{ code: string; name: string | null; n: number | string }>(sql`
      select c.code, max(${countries.name}) as name, count(*) as n
      from ${telegramSubscribers} cross join unnest(${telegramSubscribers.countryCodes}) as c(code)
      left join ${countries} on ${countries.code} = c.code
      where ${telegramSubscribers.status} = 'active'
      group by c.code
      order by n desc, c.code
      limit 200`),
    db.select({ n: count() }).from(telegramSubscribers).where(and(active, sql`cardinality(${telegramSubscribers.countryCodes}) = 0`)),
    db
      .select({ status: telegramAlertSends.status, n: count() })
      .from(telegramAlertSends)
      .where(sql`${telegramAlertSends.createdAt} > now() - interval '24 hours'`)
      .groupBy(telegramAlertSends.status),
  ]);

  const byStatus = Object.fromEntries(TELEGRAM_SUBSCRIBER_STATUSES.map((s) => [s, 0])) as Record<TelegramSubscriberStatus, number>;
  for (const row of statusRows) byStatus[row.status] = Number(row.n);
  const last24h = Object.fromEntries(TELEGRAM_ALERT_STATUSES.map((s) => [s, 0])) as Record<TelegramAlertStatus, number>;
  for (const row of sendRows) last24h[row.status] = Number(row.n);

  return {
    byStatus,
    byTrade: tradeRows.rows.map((r) => ({ trade: r.trade, subscribers: Number(r.n) })),
    anyTrade: Number(anyTradeRows[0]?.n ?? 0),
    byCountry: countryRows.rows.map((r) => ({ code: r.code, name: r.name ?? r.code, subscribers: Number(r.n) })),
    anyCountry: Number(anyCountryRows[0]?.n ?? 0),
    last24h,
  };
}

/** The newest failure reason of the last 24 hours (plain English, never a token or chat id), for the page. */
export async function latestAlertFailure(): Promise<{ error: string; at: Date } | null> {
  const [row] = await db
    .select({ error: telegramAlertSends.error, at: telegramAlertSends.createdAt })
    .from(telegramAlertSends)
    .where(and(eq(telegramAlertSends.status, "failed"), sql`${telegramAlertSends.createdAt} > now() - interval '24 hours'`))
    .orderBy(desc(telegramAlertSends.createdAt))
    .limit(1);
  return row?.error ? { error: row.error, at: row.at } : null;
}

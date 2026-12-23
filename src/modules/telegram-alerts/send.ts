import "server-only";

import { and, asc, count, eq, gt, inArray, isNull, sql } from "drizzle-orm";

import type { FeatureKey } from "@/config/features";
import { db } from "@/db";
import { cmsEntries, countries, jobCategories, jobs } from "@/db/schema";
import { TELEGRAM_ALERT_LOCALES, telegramAlertSends, telegramSubscribers, type TelegramAlertLocale, type TelegramAlertSource } from "@/db/schema/telegram-alerts";
import { formatPay } from "@/components/public/requirements/data";
import { absoluteUrl } from "@/lib/env";
import { formatSalaryRange } from "@/lib/format";
import type { RequirementPostData } from "@/modules/content/collections";
import { loadJobVisibilityFlags, publicJobConditions } from "@/modules/jobs/filters";
import { posterMatchesFilters, type AlertPoster } from "@/modules/push/alerts";
import { getSetting, isFeatureEnabled } from "@/modules/settings";
import { loadCaptionLines } from "@/modules/social/captions";

import { telegramCall, telegramFailureText, type TelegramCallResult } from "./api";
import { loadBotCredentials } from "./credentials";
import { loadTelegramT, type TelegramT } from "./i18n";

/**
 * telegram_alerts.send { type, id }: the alert for one newly published requirement poster or job to every active
 * subscriber it matches (posterMatchesFilters, the same rule as the browser push alerts). Only chats that pressed
 * Start and finished the questions are active; nobody else is ever messaged.
 *
 * Per subscriber: over telegram_alerts.daily_cap alerts sent in the last 24 hours -> a "capped" row and nothing sent;
 * else a "sent" row first (the unique index makes a retried task skip anyone already handled), then the message.
 * Telegram 403 (blocked) or "chat not found" -> the subscriber becomes blocked; 429 -> one wait of retry_after, then
 * failed. At most about 25 messages a second. Sending stops between pages when a switch goes off.
 */

const PAGE_SIZE = 200;
const MIN_GAP_MS = 40;
const MAX_RETRY_WAIT_S = 30;
const UTM = "utm_source=telegram_bot&utm_medium=alert";

/** The switches that must all be on for one source (bot, sending, the source's own switch and its public pages). */
export const SOURCE_FEATURES: Record<TelegramAlertSource, FeatureKey[]> = {
  requirement_post: ["telegram_alerts.bot", "telegram_alerts.sending", "telegram_alerts.requirements", "site.requirements"],
  job: ["telegram_alerts.bot", "telegram_alerts.sending", "telegram_alerts.jobs", "site.job_board"],
};

export async function sourceSwitchesOn(type: TelegramAlertSource): Promise<boolean> {
  const states = await Promise.all(SOURCE_FEATURES[type].map((key) => isFeatureEnabled(key)));
  return states.every(Boolean);
}

type AlertItem = {
  /** For matching (a job's trade is its category, else its title). */
  match: AlertPoster;
  title: string;
  countryName: string | null;
  /** "Welder - 1500 SAR" lines, salary only when published, always with its currency. */
  trades: string[];
  /** A job's published salary when it has no trade to put it on. */
  salary: string | null;
  url: string;
};

function withUtm(path: string): string {
  return `${absoluteUrl(path)}${path.includes("?") ? "&" : "?"}${UTM}`;
}

async function countryName(code: string | null): Promise<string | null> {
  if (!code) return null;
  const [row] = await db.select({ name: countries.name }).from(countries).where(eq(countries.code, code)).limit(1);
  return row?.name ?? code;
}

/** A published, not expired requirement poster (unpublish time and Apply by date not passed). */
async function loadPoster(id: string): Promise<AlertItem | null> {
  const [row] = await db
    .select({ slug: cmsEntries.slug, title: cmsEntries.title, data: cmsEntries.data })
    .from(cmsEntries)
    .where(
      and(
        eq(cmsEntries.id, id),
        eq(cmsEntries.collection, "requirement_posts"),
        eq(cmsEntries.status, "published"),
        isNull(cmsEntries.deletedAt),
        sql`${cmsEntries.publishedVersion} is not null`,
        sql`(${cmsEntries.unpublishAt} is null or ${cmsEntries.unpublishAt} > now())`,
      ),
    )
    .limit(1);
  if (!row) return null;
  const data = (row.data ?? {}) as Partial<RequirementPostData>;
  const applyBy = typeof data.applyBy === "string" ? data.applyBy.slice(0, 10) : "";
  if (/^\d{4}-\d{2}-\d{2}$/.test(applyBy) && applyBy < new Date().toISOString().slice(0, 10)) return null;
  const code = typeof data.countryCode === "string" && /^[A-Z]{2}$/.test(data.countryCode) ? data.countryCode : null;
  const trades = (Array.isArray(data.trades) ? data.trades : []).filter((t) => t && typeof t.trade === "string" && t.trade.trim());
  const name = await countryName(code);
  return {
    match: { slug: row.slug, title: row.title, countryCode: code, countryName: name, trades },
    title: row.title,
    countryName: name,
    trades: trades.map((t) => {
      const pay = formatPay(t.salary, t.currency);
      return `${t.trade.trim()}${pay ? ` - ${pay}` : ""}`;
    }),
    salary: null,
    url: withUtm(`/requirements/${row.slug}`),
  };
}

/** A job that is public right now (publicJobConditions, the only public visibility rule). */
async function loadJob(id: string): Promise<AlertItem | null> {
  const flags = await loadJobVisibilityFlags();
  const [row] = await db
    .select({
      slug: jobs.slug,
      title: jobs.title,
      countryCode: jobs.countryCode,
      category: jobCategories.name,
      salaryMinMinor: jobs.salaryMinMinor,
      salaryMaxMinor: jobs.salaryMaxMinor,
      salaryCurrency: jobs.salaryCurrency,
      salaryPeriod: jobs.salaryPeriod,
      salaryVisible: jobs.salaryVisible,
    })
    .from(jobs)
    .leftJoin(jobCategories, eq(jobCategories.id, jobs.jobCategoryId))
    .where(and(eq(jobs.id, id), ...publicJobConditions(flags)))
    .limit(1);
  if (!row) return null;
  const salary = row.salaryVisible ? formatSalaryRange(row.salaryMinMinor, row.salaryMaxMinor, row.salaryCurrency, row.salaryPeriod) : null;
  const name = await countryName(row.countryCode);
  const trade = row.category?.trim() || null;
  return {
    match: { slug: row.slug, title: row.title, countryCode: row.countryCode, countryName: name, trades: [{ trade: trade ?? row.title }] },
    title: row.title,
    countryName: name,
    trades: trade ? [`${trade}${salary ? ` - ${salary}` : ""}`] : [],
    salary: trade ? null : salary,
    url: withUtm(`/jobs/${row.slug}`),
  };
}

/** The alert in one language (`t`: loadTelegramT of the subscriber's language). */
export function alertText(type: TelegramAlertSource, item: AlertItem, t: TelegramT, noFeeLine: string): string {
  const lines = [t(type === "job" ? "alert.job" : "alert.requirement"), item.title.slice(0, 200)];
  if (item.countryName) lines.push(t("alert.country", { country: item.countryName }));
  if (item.trades.length) lines.push(t("alert.trades", { trades: item.trades.slice(0, 10).join(", ").slice(0, 1000) }));
  if (item.salary) lines.push(t("alert.salary", { salary: item.salary }));
  lines.push("", noFeeLine.slice(0, 500), "", t("alert.link", { url: item.url }), t("alert.stop"));
  return lines.join("\n");
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

async function sendWithOneRetry(token: string, chatId: number, text: string): Promise<TelegramCallResult<unknown>> {
  const body = { chat_id: chatId, text };
  const first = await telegramCall(token, "sendMessage", body);
  if (first.ok || first.kind !== "api" || first.status !== 429) return first;
  await sleep(Math.min(first.retryAfter ?? 1, MAX_RETRY_WAIT_S) * 1000);
  return telegramCall(token, "sendMessage", body);
}

export type AlertRunCounts = { sent: number; capped: number; failed: number; blocked: number; skipped: number; stopped: boolean };

export async function sendTelegramAlert(type: TelegramAlertSource, id: string): Promise<AlertRunCounts | null> {
  const counts: AlertRunCounts = { sent: 0, capped: 0, failed: 0, blocked: 0, skipped: 0, stopped: false };
  if (!(await sourceSwitchesOn(type))) return null;
  const credentials = await loadBotCredentials();
  if (!credentials) return null;
  const item = type === "job" ? await loadJob(id) : await loadPoster(id);
  if (!item) return null;

  const [cap, lines] = await Promise.all([getSetting("telegram_alerts.daily_cap"), loadCaptionLines()]);
  // The alert in every bot language, built once with the staff's Website text changes on top of the code text.
  const translators = await Promise.all(TELEGRAM_ALERT_LOCALES.map((locale) => loadTelegramT(locale)));
  const texts = new Map<TelegramAlertLocale, string>(TELEGRAM_ALERT_LOCALES.map((locale, i) => [locale, alertText(type, item, translators[i]!, lines.noFeeLine)]));
  const textFor = (locale: TelegramAlertLocale) => texts.get(locale) ?? texts.get("en")!;

  let lastSendAt = 0;
  let afterId: string | null = null;
  for (;;) {
    const batch: { id: string; chatId: number; locale: TelegramAlertLocale; trades: string[]; countryCodes: string[] }[] = await db
      .select({ id: telegramSubscribers.id, chatId: telegramSubscribers.chatId, locale: telegramSubscribers.locale, trades: telegramSubscribers.trades, countryCodes: telegramSubscribers.countryCodes })
      .from(telegramSubscribers)
      .where(and(eq(telegramSubscribers.status, "active"), afterId ? gt(telegramSubscribers.id, afterId) : undefined))
      .orderBy(asc(telegramSubscribers.id))
      .limit(PAGE_SIZE);
    if (!batch.length) break;
    afterId = batch[batch.length - 1]!.id;

    const targets = batch.filter((s) => posterMatchesFilters(item.match, { trades: s.trades, countryCodes: s.countryCodes }));
    counts.skipped += batch.length - targets.length;
    const sentToday = targets.length
      ? await db
          .select({ subscriberId: telegramAlertSends.subscriberId, n: count() })
          .from(telegramAlertSends)
          .where(
            and(
              inArray(
                telegramAlertSends.subscriberId,
                targets.map((s) => s.id),
              ),
              eq(telegramAlertSends.status, "sent"),
              sql`${telegramAlertSends.createdAt} > now() - interval '24 hours'`,
            ),
          )
          .groupBy(telegramAlertSends.subscriberId)
      : [];
    const used = new Map(sentToday.map((r) => [r.subscriberId, Number(r.n)]));

    for (const sub of targets) {
      const source = { subscriberId: sub.id, sourceType: type, sourceId: id };
      if ((used.get(sub.id) ?? 0) >= cap) {
        const capped = await db.insert(telegramAlertSends).values({ ...source, status: "capped" }).onConflictDoNothing().returning({ id: telegramAlertSends.id });
        if (capped.length) counts.capped += 1;
        continue;
      }
      const [row] = await db.insert(telegramAlertSends).values({ ...source, status: "sent" }).onConflictDoNothing().returning({ id: telegramAlertSends.id });
      if (!row) continue;

      const wait = lastSendAt + MIN_GAP_MS - Date.now();
      if (wait > 0) await sleep(wait);
      lastSendAt = Date.now();
      const result = await sendWithOneRetry(credentials.botToken, sub.chatId, textFor(sub.locale));
      if (result.ok) {
        await db.update(telegramSubscribers).set({ lastAlertAt: new Date() }).where(eq(telegramSubscribers.id, sub.id));
        counts.sent += 1;
        continue;
      }
      await db.update(telegramAlertSends).set({ status: "failed", error: telegramFailureText(result) }).where(eq(telegramAlertSends.id, row.id));
      counts.failed += 1;
      if (result.kind === "api" && (result.status === 403 || (result.status === 400 && /chat not found/i.test(result.description)))) {
        await db.update(telegramSubscribers).set({ status: "blocked", stoppedAt: new Date() }).where(eq(telegramSubscribers.id, sub.id));
        counts.blocked += 1;
      }
      if (result.kind === "api" && result.status === 401) {
        // The token was revoked: nothing else can be sent. Staff see it on the Telegram job alerts page.
        counts.stopped = true;
        return counts;
      }
    }

    if (batch.length < PAGE_SIZE) break;
    if (!(await sourceSwitchesOn(type))) {
      counts.stopped = true;
      break;
    }
  }
  return counts;
}

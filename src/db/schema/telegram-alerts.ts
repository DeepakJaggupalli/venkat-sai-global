/**
 * Telegram job alerts bot for workers (telegram_alerts.bot). Layer 73 — imports nothing from another schema file.
 *
 *  - telegram_subscribers: one row per private Telegram chat that pressed Start in our bot. Only the numeric chat id
 *    is kept (never the name, username or phone number). The worker picks a language, trades and countries in the bot;
 *    an empty list means "any". Typing stop sets status stopped; Telegram answering 403 (bot blocked) sets blocked.
 *    Only active rows are ever messaged; a chat that never pressed Start has no row, so it is never messaged.
 *  - telegram_alert_sends: one row per alert per subscriber (the unique index stops a second message for the same
 *    item), also used for the per-day cap (telegram_alerts.daily_cap). Over the cap the row is "capped" and nothing is
 *    sent. A daily task deletes rows older than 90 days and stopped or blocked subscribers after 30 days.
 * Never seeded.
 */
import { sql } from "drizzle-orm";
import { bigint, check, index, pgTable, text, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { createdAtOnly, emptyTextArray, pk, timestamps, tstz } from "./_shared";

/** setting_up = pressed Start, still choosing · active = gets alerts · stopped = typed stop · blocked = blocked the bot. */
export const TELEGRAM_SUBSCRIBER_STATUSES = ["setting_up", "active", "stopped", "blocked"] as const;
export type TelegramSubscriberStatus = (typeof TELEGRAM_SUBSCRIBER_STATUSES)[number];

/** The bot's languages (the People Portal languages). */
export const TELEGRAM_ALERT_LOCALES = ["en", "hi", "te"] as const;
export type TelegramAlertLocale = (typeof TELEGRAM_ALERT_LOCALES)[number];

/** Where the worker is in the bot's setup questions (done = alerts on). */
export const TELEGRAM_SETUP_STEPS = ["language", "trades", "countries", "done"] as const;
export type TelegramSetupStep = (typeof TELEGRAM_SETUP_STEPS)[number];

/** requirement_post = a published requirement poster (/requirements/<slug>) · job = a published job (/jobs/<slug>). */
export const TELEGRAM_ALERT_SOURCES = ["requirement_post", "job"] as const;
export type TelegramAlertSource = (typeof TELEGRAM_ALERT_SOURCES)[number];

/** sent · failed (Telegram refused or timed out; not retried) · capped (over the daily cap; nothing sent). */
export const TELEGRAM_ALERT_STATUSES = ["sent", "failed", "capped"] as const;
export type TelegramAlertStatus = (typeof TELEGRAM_ALERT_STATUSES)[number];

/** Most trades and countries one worker can pick. */
export const TELEGRAM_MAX_CHOICES = 10;

export const telegramSubscribers = pgTable(
  "telegram_subscribers",
  {
    id: pk(),
    /** Telegram private chat id (the only identifier kept). */
    chatId: bigint({ mode: "number" }).notNull(),
    status: text({ enum: TELEGRAM_SUBSCRIBER_STATUSES }).notNull().default("setting_up"),
    locale: text({ enum: TELEGRAM_ALERT_LOCALES }).notNull().default("en"),
    setupStep: text({ enum: TELEGRAM_SETUP_STEPS }).notNull().default("language"),
    /** Lower-case trade words from the bot's list; empty = any trade. */
    trades: text().array().notNull().default(emptyTextArray),
    /** ISO country codes; empty = any country. */
    countryCodes: text().array().notNull().default(emptyTextArray),
    startedAt: tstz().notNull().defaultNow(),
    /** When the worker typed stop or blocked the bot (cleared on a new Start). */
    stoppedAt: tstz(),
    lastAlertAt: tstz(),
    ...timestamps,
  },
  (t) => [
    uniqueIndex("telegram_subscribers_chat_uq").on(t.chatId),
    index("telegram_subscribers_status_idx").on(t.status),
    check("telegram_subscribers_trades_chk", sql`cardinality(${t.trades}) <= 10`),
    check("telegram_subscribers_countries_chk", sql`cardinality(${t.countryCodes}) <= 10`),
    check("telegram_subscribers_stopped_chk", sql`(${t.status} in ('stopped', 'blocked')) = (${t.stoppedAt} is not null)`),
  ],
);

export const telegramAlertSends = pgTable(
  "telegram_alert_sends",
  {
    id: pk(),
    subscriberId: uuid()
      .notNull()
      .references(() => telegramSubscribers.id, { onDelete: "cascade" }),
    sourceType: text({ enum: TELEGRAM_ALERT_SOURCES }).notNull(),
    /** Id of the poster (cms entry) or job (no FK: two tables). */
    sourceId: uuid().notNull(),
    status: text({ enum: TELEGRAM_ALERT_STATUSES }).notNull(),
    /** Plain-English reason of a failure (never the bot token). */
    error: text(),
    ...createdAtOnly,
  },
  (t) => [
    uniqueIndex("telegram_alert_sends_one_uq").on(t.subscriberId, t.sourceType, t.sourceId),
    index("telegram_alert_sends_subscriber_created_idx").on(t.subscriberId, t.createdAt),
    index("telegram_alert_sends_source_idx").on(t.sourceType, t.sourceId),
    index("telegram_alert_sends_created_idx").on(t.createdAt),
    check("telegram_alert_sends_error_chk", sql`${t.error} is null or char_length(${t.error}) <= 300`),
  ],
);

export type TelegramSubscriberRow = typeof telegramSubscribers.$inferSelect;
export type TelegramAlertSendRow = typeof telegramAlertSends.$inferSelect;

import "server-only";

import { eq } from "drizzle-orm";

import { db } from "@/db";
import { TELEGRAM_ALERT_LOCALES, TELEGRAM_MAX_CHOICES, telegramSubscribers, type TelegramSubscriberRow } from "@/db/schema/telegram-alerts";
import { rateLimit } from "@/lib/rate-limit";
import { getSetting } from "@/modules/settings";

import { telegramCall, type InlineButton, type InlineKeyboard } from "./api";
import { botCountries, botTrades, tradeValue } from "./choices";
import type { TelegramBotCredentials } from "./credentials";
import { guessLocale, isStopText, isTelegramLocale, languageName, loadTelegramT, type TelegramT } from "./i18n";
import type { TelegramUpdate } from "./schemas";

/**
 * The bot's conversation, one update at a time (webhook route). Only private chats are answered; groups and
 * channels are ignored. Nothing from a message is stored except the numeric chat id and the worker's own choices
 * (language, trades, countries): never the text, a name or a username.
 *
 *   /start              -> row (setting_up, step language), language buttons      (pressing Start is the consent)
 *   l:<locale>          -> language saved, trade buttons
 *   t:=<trade> / t:any  -> toggle a trade (up to 10) / any trade;  t:done -> country buttons  (t:<n> for long names)
 *   c:<code> / c:any    -> toggle a country (up to 10) / any country; c:done -> active, confirmation
 *   /settings           -> the questions again (alerts keep coming meanwhile)
 *   stop, /stop, the Hindi and Telugu stop words -> stopped, confirmation
 *   anything else       -> short help
 */

const CHAT_LIMIT_PER_MINUTE = 30;
const START_RE = /^\/start(@\w+)?(\s|$)/i;
const SETTINGS_RE = /^\/settings(@\w+)?(\s|$)/i;
const TICK = "✓ ";

type Ctx = { token: string; chatId: number };

async function findSubscriber(chatId: number): Promise<TelegramSubscriberRow | null> {
  const [row] = await db.select().from(telegramSubscribers).where(eq(telegramSubscribers.chatId, chatId)).limit(1);
  return row ?? null;
}

function isOn(row: TelegramSubscriberRow | null): row is TelegramSubscriberRow & { status: "setting_up" | "active" } {
  return !!row && (row.status === "setting_up" || row.status === "active");
}

async function send(ctx: Ctx, text: string, keyboard?: InlineKeyboard): Promise<void> {
  await telegramCall(ctx.token, "sendMessage", { chat_id: ctx.chatId, text, ...(keyboard ? { reply_markup: keyboard } : {}), link_preview_options: { is_disabled: true } });
}

function rows(buttons: InlineButton[], perRow = 2): InlineButton[][] {
  const out: InlineButton[][] = [];
  for (let i = 0; i < buttons.length; i += perRow) out.push(buttons.slice(i, i + perRow));
  return out;
}

function languageKeyboard(): InlineKeyboard {
  return { inline_keyboard: [TELEGRAM_ALERT_LOCALES.map((locale) => ({ text: languageName(locale), callback_data: `l:${locale}` }))] };
}

/** The language question in all three languages (the worker has not chosen one yet). */
async function languagePrompt(): Promise<string> {
  const translators = await Promise.all(TELEGRAM_ALERT_LOCALES.map((locale) => loadTelegramT(locale)));
  return translators.map((t) => t("language.prompt")).join("\n");
}

/** Telegram allows 64 bytes of callback data. */
const CALLBACK_MAX_BYTES = 64;

/**
 * A trade button carries the trade itself ("t:=welder") so a press still means that trade when the list changed
 * since the message was sent (a new poster adds a trade); a name too long for the callback falls back to its place.
 */
function tradeCallback(trade: string, index: number): string {
  const data = `t:=${tradeValue(trade)}`;
  return Buffer.byteLength(data, "utf8") <= CALLBACK_MAX_BYTES ? data : `t:${index}`;
}

function tradesKeyboard(t: TelegramT, trades: string[], selected: readonly string[]): InlineKeyboard {
  const buttons = trades.map((trade, i) => ({ text: `${selected.includes(tradeValue(trade)) ? TICK : ""}${trade}`, callback_data: tradeCallback(trade, i) }));
  return {
    inline_keyboard: [...rows(buttons), [{ text: `${selected.length ? "" : TICK}${t("any.trade")}`, callback_data: "t:any" }], [{ text: t("done"), callback_data: "t:done" }]],
  };
}

function countriesKeyboard(t: TelegramT, countries: { code: string; name: string }[], selected: readonly string[]): InlineKeyboard {
  const buttons = countries.map((c) => ({ text: `${selected.includes(c.code) ? TICK : ""}${c.name}`, callback_data: `c:${c.code}` }));
  return {
    inline_keyboard: [...rows(buttons), [{ text: `${selected.length ? "" : TICK}${t("any.country")}`, callback_data: "c:any" }], [{ text: t("done"), callback_data: "c:done" }]],
  };
}

async function askTrades(ctx: Ctx, row: TelegramSubscriberRow): Promise<void> {
  const t = await loadTelegramT(row.locale);
  const trades = await botTrades();
  if (!trades.length) {
    // Nothing to pick from yet: every trade, straight to the countries.
    await db.update(telegramSubscribers).set({ trades: [], setupStep: "countries" }).where(eq(telegramSubscribers.id, row.id));
    await askCountries(ctx, { ...row, trades: [] });
    return;
  }
  await send(ctx, t("trades.prompt", { max: TELEGRAM_MAX_CHOICES }), tradesKeyboard(t, trades, row.trades));
}

async function askCountries(ctx: Ctx, row: TelegramSubscriberRow): Promise<void> {
  const t = await loadTelegramT(row.locale);
  const countries = await botCountries();
  if (!countries.length) {
    await finish(ctx, { ...row, countryCodes: [] });
    return;
  }
  await send(ctx, t("countries.prompt", { max: TELEGRAM_MAX_CHOICES }), countriesKeyboard(t, countries, row.countryCodes));
}

/** Setup done: alerts on, and a confirmation with what was chosen, the daily cap, how to change and how to stop. */
async function finish(ctx: Ctx, row: TelegramSubscriberRow): Promise<void> {
  const t = await loadTelegramT(row.locale);
  await db
    .update(telegramSubscribers)
    .set({ status: "active", setupStep: "done", countryCodes: row.countryCodes, stoppedAt: null })
    .where(eq(telegramSubscribers.id, row.id));
  const [trades, countries, cap] = await Promise.all([botTrades(), botCountries(), getSetting("telegram_alerts.daily_cap")]);
  const tradeNames = row.trades.map((value) => trades.find((trade) => tradeValue(trade) === value) ?? value);
  const countryNames = row.countryCodes.map((code) => countries.find((c) => c.code === code)?.name ?? code);
  await send(
    ctx,
    [
      t("saved"),
      t("saved.trades", { trades: tradeNames.length ? tradeNames.join(", ") : t("any.trade") }),
      t("saved.countries", { countries: countryNames.length ? countryNames.join(", ") : t("any.country") }),
      t("saved.cap", { count: cap }),
      "",
      t("howTo"),
    ].join("\n"),
  );
}

async function onStart(ctx: Ctx, languageCode: string | undefined): Promise<void> {
  const existing = await findSubscriber(ctx.chatId);
  const locale = existing?.locale ?? guessLocale(languageCode);
  const now = new Date();
  await db
    .insert(telegramSubscribers)
    .values({ chatId: ctx.chatId, locale, status: "setting_up", setupStep: "language", startedAt: now })
    .onConflictDoUpdate({ target: telegramSubscribers.chatId, set: { status: "setting_up", setupStep: "language", stoppedAt: null, startedAt: now } });
  const t = await loadTelegramT(locale);
  await send(ctx, `${t("start")}\n${t("privacy")}\n\n${await languagePrompt()}`, languageKeyboard());
}

async function onSettings(ctx: Ctx, row: TelegramSubscriberRow | null, languageCode: string | undefined): Promise<void> {
  if (!isOn(row)) {
    await send(ctx, (await loadTelegramT(row?.locale ?? guessLocale(languageCode)))("notStarted"));
    return;
  }
  await db.update(telegramSubscribers).set({ setupStep: "language" }).where(eq(telegramSubscribers.id, row.id));
  await send(ctx, await languagePrompt(), languageKeyboard());
}

async function onStop(ctx: Ctx, row: TelegramSubscriberRow | null, languageCode: string | undefined): Promise<void> {
  if (isOn(row)) {
    await db.update(telegramSubscribers).set({ status: "stopped", stoppedAt: new Date() }).where(eq(telegramSubscribers.id, row.id));
  }
  await send(ctx, (await loadTelegramT(row?.locale ?? guessLocale(languageCode)))("stopped"));
}

async function onText(ctx: Ctx, text: string, languageCode: string | undefined): Promise<void> {
  const value = text.trim();
  if (START_RE.test(value)) return onStart(ctx, languageCode);
  const row = await findSubscriber(ctx.chatId);
  if (isStopText(value)) return onStop(ctx, row, languageCode);
  if (SETTINGS_RE.test(value)) return onSettings(ctx, row, languageCode);
  const t = await loadTelegramT(row?.locale ?? guessLocale(languageCode));
  await send(ctx, isOn(row) ? t("help") : t("notStarted"));
}

function toggle(list: readonly string[], value: string): string[] | "full" {
  if (list.includes(value)) return list.filter((v) => v !== value);
  if (list.length >= TELEGRAM_MAX_CHOICES) return "full";
  return [...list, value];
}

/** Answers a button press. Returns the short notice to show on the button press, or undefined. */
async function onButton(ctx: Ctx, messageId: number | null, data: string, languageCode: string | undefined): Promise<string | undefined> {
  const row = await findSubscriber(ctx.chatId);
  if (!isOn(row)) return (await loadTelegramT(row?.locale ?? guessLocale(languageCode)))("notStarted");
  const t = await loadTelegramT(row.locale);
  // Split at the first colon only: a trade value may itself contain one.
  const colon = data.indexOf(":");
  const kind = colon < 0 ? data : data.slice(0, colon);
  const value = colon < 0 ? "" : data.slice(colon + 1);

  if (kind === "l") {
    if (!isTelegramLocale(value) || row.setupStep !== "language") return undefined;
    await db.update(telegramSubscribers).set({ locale: value, setupStep: "trades" }).where(eq(telegramSubscribers.id, row.id));
    await askTrades(ctx, { ...row, locale: value, setupStep: "trades" });
    return undefined;
  }

  if (kind === "t") {
    if (row.setupStep !== "trades") return undefined;
    if (value === "done" || value === "any") {
      const trades = value === "any" ? [] : row.trades;
      await db.update(telegramSubscribers).set({ trades, setupStep: "countries" }).where(eq(telegramSubscribers.id, row.id));
      await askCountries(ctx, { ...row, trades, setupStep: "countries" });
      return undefined;
    }
    const list = await botTrades();
    const trade = value.startsWith("=") ? list.find((item) => tradeValue(item) === value.slice(1)) : /^\d{1,2}$/.test(value) ? list[Number(value)] : undefined;
    if (!trade) return undefined;
    const next = toggle(row.trades, tradeValue(trade));
    if (next === "full") return t("limit", { max: TELEGRAM_MAX_CHOICES });
    await db.update(telegramSubscribers).set({ trades: next }).where(eq(telegramSubscribers.id, row.id));
    if (messageId) await telegramCall(ctx.token, "editMessageReplyMarkup", { chat_id: ctx.chatId, message_id: messageId, reply_markup: tradesKeyboard(t, list, next) });
    return undefined;
  }

  if (kind === "c") {
    if (row.setupStep !== "countries") return undefined;
    if (value === "done" || value === "any") {
      await finish(ctx, { ...row, countryCodes: value === "any" ? [] : row.countryCodes });
      return undefined;
    }
    const countries = await botCountries();
    if (!/^[A-Z]{2}$/.test(value) || !countries.some((c) => c.code === value)) return undefined;
    const next = toggle(row.countryCodes, value);
    if (next === "full") return t("limit", { max: TELEGRAM_MAX_CHOICES });
    await db.update(telegramSubscribers).set({ countryCodes: next }).where(eq(telegramSubscribers.id, row.id));
    if (messageId) await telegramCall(ctx.token, "editMessageReplyMarkup", { chat_id: ctx.chatId, message_id: messageId, reply_markup: countriesKeyboard(t, countries, next) });
    return undefined;
  }
  return undefined;
}

/**
 * Handle one webhook update. Only `message` and `callback_query` from private chats; at most 30 updates a minute
 * per chat (more are dropped without an answer).
 */
export async function handleTelegramUpdate(update: TelegramUpdate, credentials: TelegramBotCredentials): Promise<void> {
  const token = credentials.botToken;

  if (update.message) {
    const { chat, text, from } = update.message;
    if (chat.type !== "private" || !text) return;
    if (!(await rateLimit(`telegram-alerts:chat:${chat.id}`, CHAT_LIMIT_PER_MINUTE, 60)).allowed) return;
    await onText({ token, chatId: chat.id }, text, from?.language_code);
    return;
  }

  const query = update.callback_query;
  if (!query) return;
  const chat = query.message?.chat;
  if (!chat || chat.type !== "private" || !query.data) {
    await telegramCall(token, "answerCallbackQuery", { callback_query_id: query.id });
    return;
  }
  if (!(await rateLimit(`telegram-alerts:chat:${chat.id}`, CHAT_LIMIT_PER_MINUTE, 60)).allowed) return;
  let notice: string | undefined;
  try {
    notice = await onButton({ token, chatId: chat.id }, query.message?.message_id ?? null, query.data, query.from?.language_code);
  } finally {
    // Always stop the button's spinner, also when handling failed.
    await telegramCall(token, "answerCallbackQuery", { callback_query_id: query.id, ...(notice ? { text: notice } : {}) });
  }
}

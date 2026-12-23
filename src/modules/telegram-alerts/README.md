# telegram-alerts — Telegram job alerts bot for workers

A worker opens our Telegram bot, presses **Start**, picks a language (en/hi/te), up to 10 trades and up to 10
countries (nothing picked = any), and gets each new matching published requirement poster or job with its link.
Typing `stop` (or `/stop`, or the Hindi or Telugu stop word) ends it; `/settings` asks the questions again. Free
Telegram Bot API through a webhook with a secret. Separate from the channel posting of Post everywhere
(`src/modules/social`): nothing is shared, and if the owner reuses the same bot, its webhook belongs to this feature.

## Switches and settings
- `telegram_alerts.bot`: the page, the webhook (off = 200 {} and ignored), the links' parent.
- `telegram_alerts.sending` (Pause all sending / Resume on the page, via `setFlagEnabledAction`, settings.flags).
- `telegram_alerts.requirements`, `telegram_alerts.jobs` (parent sending), plus `site.requirements` / `site.job_board`.
- `telegram_alerts.links`: the Get job alerts on Telegram link (requirements page, People Portal job alerts page).
- Settings: `telegram_alerts.bot_credentials` (encrypted, written only by `connectBot`), `telegram_alerts.daily_cap`
  (1..30), `telegram_alerts.trades` (comma list; blank = the trades on the open requirement posters; 30 offered).
- Nothing works until a bot token is saved on `/admin/telegram-alerts`.

## Public API
- `queueTelegramAlert({ type, id }, tx)` (`queue.ts`): call inside the publication transaction (first publication of a
  requirement poster in `content/entries.ts`, a job going live in `jobs/publication.ts`). Savepoint, never blocks;
  dedupeKey `telegram.alert:<type>:<id>`; returns at once unless the switches are on and a bot is connected.
- `TelegramAlertsLink` (`src/components/telegram-alerts/telegram-link.tsx`): server component, null while off.
- Tasks: `telegram_alerts.send` (one-off) and `telegram_alerts.cleanup` (daily: alert records older than 90 days,
  stopped/blocked workers 30 days after they stopped).

## Files
`api.ts` (Bot API calls, never logs the token) · `credentials.ts` · `choices.ts` (trade and country buttons) ·
`bot.ts` (update handling) · `send.ts` (matching with `posterMatchesFilters`, daily cap, sending) · `queue.ts` ·
`queries.ts` (counts for the page) · `service.ts` (connect/disconnect, webhook state) · `actions.ts` · `tasks.ts` ·
`i18n.ts` (namespace `worker-telegram`) · `schemas.ts`. Route: `src/app/api/v1/telegram/webhook/route.ts`.

## Rules
- Only private chats that pressed Start are stored; only `active` rows (setup finished) get alerts. Never groups.
- Only the numeric chat id and the worker's choices are kept: never names, usernames or message text.
- Alerts print only what the poster or job says; salary only when published, always with its currency; the no-fee
  line from Social captions always.
- Per chat at most 30 updates a minute; sending at most about 25 messages a second; 403 = blocked.

Hindi and Telugu texts in `src/i18n/messages/{hi,te}/worker-telegram.json` need native-speaker review.

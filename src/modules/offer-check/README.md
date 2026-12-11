# Offer letter checker and take-home converter (`site.offer_check`)

A free public page, `/check-my-offer` (English, Hindi, Telugu via `?lang=`), where a worker goes through the 19
points a Gulf job offer should state (Written clearly / Written, but not clear / Not written) and 8 warning-sign
questions (Yes / No / Not sure). Everything is worked out in the browser: red flags with what to do, things worth
checking, what is missing or unclear, and a printable list of questions to ask before signing. A take-home
calculator turns a monthly amount in AED, SAR, QAR, OMR, KWD or BHD (basic + fixed allowances - own costs, all in one
currency) into an approximate rupee amount at the rate our office set. The worker can send the answers to our office
(a support ticket, category `offer_check`) or share a short summary on WhatsApp.

This is the **before signing** step. After arrival, `src/modules/contract-checks` asks whether the job and pay match
the contract, and `src/modules/salary-checks` asks monthly whether the pay came in full; nothing is shared between
them. `/before-you-fly` links here (its official sources, `BEFORE_YOU_FLY_SOURCES`, are reused, never copied) and
`/safe-recruitment` shows the `OfferCheckCallout`.

## Files

| File | What it holds |
| --- | --- |
| `rules.ts` | Pure, client-safe: routes (`OFFER_CHECK_PATH`, `offerCheckHref(lang?)`, `OFFER_CHECK_ADMIN_PATH`, `OFFER_CHECK_QUEUE_HREF`), `OFFER_ITEM_KEYS` / `OFFER_ITEM_GROUPS`, `OFFER_FLAG_KEYS` / `FLAG_RULES`, `OFFER_LINKS` + `offerLinkHref`, `assessOffer`, `offerPriority`, the converter rules (`GULF_CURRENCIES`, `RATE_BOUNDS`, `parseRateInput`, `rateInputValue`, `formatRateInr`, `usableRates`, `isRateOld`, `takeHome`, `approxInrMinor`, `parseAmountInput`), `SEND_LIMITS`, `offerSummaryText`, `composeOfferCheckTicket`, English `ITEM_ADMIN_LABELS` / `FLAG_ADMIN_LABELS`. |
| `types.ts` | Answer, assessment, rate, result and label-prop types. |
| `schemas.ts` | zod: `offerAnswersSchema` (known keys and values only, at least one answer), `sendOfferCheckSchema`, `offerRatesFormSchema`, `keepDaysSchema`. |
| `i18n.ts` | Server-only: `offerCheckT`, `getOfferCheckT`, `canonicalOfferCheckPath`, `checkerLabels` (every client label as props). |
| `rates.ts` | Server-only: `getPublicRates()`, `offerCheckKeepDays()`. |
| `queries.ts` | Server-only: `offerCheckAdminView(ctx)` (settings.view), `countOpenOfferChecks(ctx)` (support.view, else null). |
| `service.ts` | Server-only: `sendOfferCheckToOffice`, `saveOfferCheckRates`, `saveOfferCheckKeepDays` (settings.manage), `purgeClosedOfferChecks`. |
| `tasks.ts` | `offer_check.purge` (daily, see `src/server/tasks/schedule.ts`). |

Ticket creation and the purge live in `src/modules/operations/offer-check-tickets.ts` (same pattern as
`fraud-reports.ts`). UI: `src/app/(public)/check-my-offer/` (page, Server Action, OG image; no `loading.tsx`, so a switched-off page answers a real 404 instead of a streamed 200),
`src/components/public/offer-check/` (checker island, answer pills, results, converter, send form, callout) and
`src/app/admin/offer-check/` (rates, keep period, open count).

## Public API

```ts
sendOfferCheckToOffice(input, { ipHash, user }): Promise<{ code: string | null; signedIn: boolean }>  // assertFeature, honeypot, consent, rate limits
saveOfferCheckRates(ctx, rates, now?): Promise<{ changed: GulfCurrency[] }>                         // settings.manage
saveOfferCheckKeepDays(ctx, days): Promise<void>                                                   // settings.manage
purgeClosedOfferChecks(now?): Promise<{ keepDays; tickets }>
getPublicRates(): Promise<PublicRate[]>; offerCheckKeepDays(): Promise<number>
offerCheckAdminView(ctx, now?); countOpenOfferChecks(ctx)
OFFER_CHECK_PATH, offerCheckHref(lang?)   // client-safe, for cross-links
```

- Routes: `GET /check-my-offer` (`?lang=en|hi|te`; canonical bare path for English; hreflang alternates; sitemap),
  `GET /check-my-offer/opengraph-image` (English), Server Action `sendOfferCheckAction`, `GET /admin/offer-check`
  (settings.view; nav item under Website with the switch; also the "Offer checker" settings group link), Server
  Actions `saveOfferCheckRatesAction` and `saveOfferCheckKeepDaysAction` (settings.manage). Staff work the checks on
  `/admin/support?category=offer_check`.

## Rules

- **Red flags.** Each warning sign has its own rule (`FLAG_RULES`): "Yes" is a red flag, except "Has the agent shown
  their eMigrate registration number?", where "No" is. "Not sure" is always worth checking. Red flags for money asked,
  costs on the worker, a kept passport or a visit visa make the ticket high priority; everything else is normal.
- **Never "safe".** The result always says it does not prove the job or employer is genuine. Links go only to
  `/safe-recruitment`, `/verify-staff` (only while `site.staff_check` is on) and official Government of India sites.
- **Rates are data.** `offer_check.exchange_rates` holds `{ [currency]: { rateE4, setAt } }` (rupees x 10,000, from 1 to
  1,000 rupees, at most 4 decimals). Only a currency whose value changes gets a new `setAt`; blank removes it. Never
  fetched or seeded: with no valid rate the calculator is hidden. Rates are shown with their date, an "old rate" note
  after 30 days and a bank-rate disclaimer; rupees are an "about" figure rounded to the nearest 100 (BigInt maths).
- **One currency at a time.** The calculator adds basic and allowances and subtracts own costs in the offer's
  currency only; the rupee figure is a separate, labelled estimate.
- **The server decides.** Answers are validated strictly and assessed again on the server; the ticket text is built
  from English labels. The only free text is the name, employer name and note.
- **Send limits:** 3 per hour and 10 per day per network (IP hash), 3 per day per phone, 5 per hour per account;
  `form_rate_limited` is logged. Honeypot hits are dropped silently.

## Privacy (DPDP)

- Nothing typed is stored unless the worker presses **Send to our office**. Answers live in React memory only: no
  URL state, no storage, no cookies; the island has `data-analytics-ignore`. WhatsApp sharing is a `wa.me` link built
  in the browser (no contact details in the text).
- Sending needs an unticked consent box (also enforced on the server and recorded as `consent: true` in the audit).
  Guests give a phone (required), and optionally a name, the employer's name and a note (the form asks not to write
  passport or bank numbers). No uploads. Under-18s are asked to get a parent's or guardian's help.
- Retention: `offer_check.keep_days` (default 180, 30 to 730) after a check is resolved or closed. The daily task
  clears the worker's name, email, phone, IP hash, their author names and their own message text. The code, the
  subject (counts only), staff replies and internal notes stay. It runs while the switch is off.
- Erasure: tickets linked to an account follow the existing account erasure.

## Language

Worker-facing text is in `src/i18n/messages/{en,hi,te}/offer-check.json` (server-only namespace; labels reach the
client components as props). Odia and Arabic visitors get English with the right `lang`. The admin page, the
ticket text and the WhatsApp summary are English. **The Hindi and Telugu texts are pending native-speaker review
before launch** (the red-flag wording is safety-relevant); until then the owner can share `?lang=en` links.

## Switch

`site.offer_check` (Website, default on). Off: the page is a 404, the send action refuses, the footer row, sitemap
entry, `/before-you-fly` chip, `/safe-recruitment` callout and admin nav item are hidden. `/admin/offer-check` stays
reachable (via Settings) so rates can be prepared before launch; the purge keeps running.

## Docs to add

- ADMIN_GUIDE: the Offer checker page (rates and their dates, the Old badge, blank removes a currency, keep period),
  and the Offer letter check category on the support desk (high priority for serious red flags).
- DPDP data map: `support_tickets` / `ticket_messages` rows of category `offer_check` (phone, optional name, employer
  name, note; IP hash), kept until `offer_check.keep_days` (default 180) after close, then cleared.
- Privacy notice: one line about the offer check (what is sent, consent, how long it is kept).
- Settings reference: `site.offer_check`, `offer_check.exchange_rates`, `offer_check.keep_days`.
- SCHEMA_NOTES: the `offer_check` ticket category is a text-enum value only (no SQL change).

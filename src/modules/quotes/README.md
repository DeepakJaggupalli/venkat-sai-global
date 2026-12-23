# quotes: quotations and service agreements for employers

Staff write a formal quote per workforce requirement (fee per worker for each trade, or fixed amounts, in ONE currency,
validity date, payment terms, optional advance and replacement period, terms and the tax wording they type). The
employer accepts it online: on the private link (`/quote/<token>`, name + a 6-digit code emailed to the quote's
recipient) or in the Employer Portal (`/employer/quotes`, members with `employer.billing.manage`). Staff then make the
service agreement (a draft `employer_contracts` row, then Activate) and the advance invoice (a draft in the invoice
editor, issued there) with one click each. Tables: `employer_quotes`, `employer_quote_lines` (migration 0028).

Rules: integer minor units of the quote's currency, never converted or added across currencies; expiry is derived
(sent and `validUntil` before today at the office); acceptance never changes the requirement's status, never issues an
invoice and never activates a contract; on acceptance the quote total is also written to
`requirement_requests.quotedFeeMinor/Currency` (audited). Workers are never charged: every quote says so.

## Switches and settings
- `commercial.quotes` (everything), `commercial.quote_links` (the private link page and link actions; `/quote/` path),
  `commercial.quote_agreements`, `commercial.quote_invoices`, `commercial.quote_alerts` (`quote.responded`),
  `employer.quotes` (Employer Portal pages and actions).
- Settings group "Quotes": `quotes.valid_days`, `quotes.link_days`, `quotes.code_minutes`, `quotes.code_tries`,
  `quotes.standard_terms` (also edited on /admin/commercial/quotes, settings.manage).

## Public API
| File | Exports |
|---|---|
| `rules.ts` (client-safe) | status labels/tones, `displayStatus`, `isQuoteExpired`, `isOpenForAnswer`, `lineAmountMinor`, `quoteTotalMinor`, `quoteWorkers`, `advanceInvoiceLines`, `percentText`, paths and switch lists, `WORKERS_NEVER_PAY` |
| `schemas.ts` (client-safe) | `quoteFormSchema` (lines as `lines:json`, max 20), `linkSendCodeSchema`, `linkAcceptSchema`, `linkDeclineSchema`, `portalAcceptSchema`, `portalDeclineSchema`, `withdrawQuoteSchema`, `standardTermsSchema`, `quoteListFiltersSchema` |
| `queries.ts` | `quoteConfig`, `officeToday`, `listQuotes`, `getQuoteDetail`, `listRequirementQuotes`, `getRequirementForQuote`, `listRequirementsForNewQuote`, `quoteOrganizationOptions` (commercial.view); `listOrgQuotes`, `getOrgQuote` (employer.billing.view, own organisation, never drafts) |
| `service.ts` | staff writes (commercial.invoices): `createQuote`, `updateQuote`, `deleteDraftQuote`, `shareQuote`, `stopQuoteLink`, `currentQuoteLink`, `emailQuoteLink`, `withdrawQuote`, `reviseQuote`, `makeServiceAgreement` (+ orgs.manage), `activateServiceAgreement`, `makeAdvanceInvoice`, `saveStandardTerms` (settings.manage) |
| `public.ts` | `loadQuoteLinkPage`, `sendAcceptCode`, `acceptViaLink`, `declineViaLink`, `acceptViaPortal`, `declineViaPortal` |
| `tokens.ts` | `quoteLink`, `readQuoteToken` (purpose `employer-quote`, version = `linkVersion`) |
| `email.ts` (pure) | `buildQuoteLinkEmail`, `buildQuoteCodeEmail` (branded layout) |
| `actions.ts` | Server Actions for the admin pages, the link page and the Employer Portal |

## Security and privacy
- The link token is a bearer secret (never logged); "Share again" and "Stop link" raise `linkVersion`.
- The acceptance code is stored as `hmacToken(code, "quote-accept:" + quoteId)` with expiry and tries; resend at most
  once a minute; rate limits per IP hash and per quote on the page, the code and the answers.
- `acceptIpHash` only, never the raw IP. The internal note is never shown to the employer.

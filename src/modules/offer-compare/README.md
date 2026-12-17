# offer-compare

"Compare two job offers" for workers, English / Hindi / Telugu, no schema, no settings, no form posts on the public
tool. Built on the offer checker (`src/modules/offer-check`): its money rules and the office exchange rates are reused,
never copied, fetched or stored.

- `/tools/compare-offers` (switch `site.compare_offers`; rupee rows `site.compare_offers_rupees`): two columns
  (Offer A / Offer B) with a name (memory only), country, Gulf currency, basic pay, fixed allowances, own costs,
  hours a day, days a week, contract months, leave days and six yes / no / not written questions. The result is a
  real table: take-home a month (`takeHome`), about take-home an hour, hours a week, take-home for the contract,
  leave, rupee estimates and the six answers. "Higher" marks (text + icon) only on money rows when both offers use
  the same currency; with different currencies a note says so and nothing is ranked. "Not written" answers say "Ask
  the employer to write this down". Each column links to the offer checker while `site.offer_check` is on. Print
  (shared `toolsPrintCss`; the form is hidden in print, the table prints) and a WhatsApp text built in the browser
  (Offer A / B, the country, amounts with currency codes; never the typed offer names). Nothing is stored: no URL
  state, no localStorage, `data-analytics-ignore` on the island. Hub card `compare_offers` (group check).
- `/talent/saved/compare?a=<slug>&b=<slug>` (switch `talent.compare_saved_jobs`, parents `portal.talent` and
  `talent.saved_jobs`): two of the signed-in worker's own saved, still-listed jobs side by side, as the public job
  query shows them (confidential employers stay hidden, salary only when shown, recruiting agent and certificate for
  overseas jobs). 404 unless the user saved both. The form on `/talent/saved` (`CompareSavedJobsForm`) is a plain GET
  form and renders nothing while the switch is off or with fewer than two open saved jobs.

## Public API

- `rules.ts` (client-safe, pure): `OFFER_SIDES`, `ALLOWANCE_KEYS`, `FACT_KEYS`, `TRI_ANSWERS`, `NUMBER_BOUNDS`,
  `OFFER_LABEL_MAX`, `emptyOffer(currency)`, `readOffer(form)` -> `{ errors, figures }`, `higherOf(a, b, sameUnit)`,
  `sameCurrency(a, b)`, `amountWithCode(minor, currency)`, `formatTenths(tenths)`, `compareShareText(intro, lines)`.
- `types.ts`: `CompareRate`, `CompareCountry`, `CompareOffersLabels`, `CompareResultLabels`, `CompareRupeeLabels`.
- `i18n.ts` (server-only): `getWorkerCompareT(lang?)` (worker-compare namespace wrapped by `overrideT`, so every word
  is editable in Website text), `compareOffersLabels(t, locale)`, `compareRupeeLabels(t, locale)` (rate, old-rate and
  bank-rate disclaimer lines are the offer checker's own texts).
- `queries.ts` (server-only): `listSavedJobsForCompare(user)` (open saved jobs, newest first, at most 50),
  `getSavedJobsPair(user, candidateId, a, b)` (both saved by the user and publicly listed, else null).

Client components: `src/components/public/offer-compare/{compare-offers,offer-column,compare-table}.tsx`. Server
component: `src/components/talent/compare-saved-form.tsx`. Route constant: `COMPARE_OFFERS_PATH` in
`src/modules/worker-tools/registry.ts`.

## Money rules

- Every offer is worked out in the minor units of its own Gulf currency. Amounts of two currencies are never added,
  subtracted or ranked. The hourly figure is "about": take-home a month / (hours a week x 52 / 12).
- Rupee figures: one `approxInrMinor` conversion per offer (or per salary end of a saved job) at the dated office rate,
  rounded to 100 rupees, labelled "about", with the old-rate note after 30 days (`isRateOld`). Never added together,
  never used for a "Higher" mark.
- Nothing here says an offer is genuine or safe; the page says so and links to the offer checker.

## Native-speaker review

The Hindi and Telugu texts in `src/i18n/messages/{hi,te}/worker-compare.json` (and the two `tool.compare_offers.*`
lines in worker-tools.json) were written by the developer and should be reviewed by a native speaker.

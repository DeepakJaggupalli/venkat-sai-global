# worker-tools

Worker tools hub (`/tools`), the "Do I need emigration clearance (ECR)?" checker (`/tools/emigration-clearance`) and
the Gulf currency to rupees converter (`/tools/currency-converter`). Public, English / Hindi / Telugu (`?lang=`), no
schema, no settings, nothing stored, no form posts: the checker and the converter work in the browser only.

## Switches

| Switch | Page | Notes |
|---|---|---|
| `site.worker_tools` | `/tools` | Header and footer links (foundation). Each card follows its own page's switch through `featureForPath`. |
| `site.ecr_checker` | `/tools/emigration-clearance` | In the sitemap. |
| `site.currency_converter` | `/tools/currency-converter` | Not found (and its card hidden) while no exchange rate is set on /admin/offer-check. Not in the sitemap. |

## Public API

- `registry.ts` (client-safe): `WORKER_TOOLS_PATH`, `ECR_CHECKER_PATH`, `CURRENCY_CONVERTER_PATH`, `WORKER_TOOLS` (the
  one list of worker tools: id, href, icon, group, whether the page takes `?lang=`), `WORKER_TOOL_GROUPS`,
  `toolsPrintCss(rootId)`.
- `ecr.ts` (client-safe, pure): `decideEcr(answers, countries)` returns `{ verdict, findings[{ key, sources }], country }`
  or null until all three questions are answered; `ECR_SOURCES` (eMigrate, PBBY, PBSK URLs reused from
  `BEFORE_YOU_FLY_SOURCES`); `ECR_REVIEWED_ON`.
- `i18n.ts` (server-only): `getWorkerToolsT(lang)`, `workerToolsT(locale)`, `canonicalToolsPath`,
  `toolsLanguageAlternates`, `ecrCountryOptions(intlLocale)` (the reviewed `COUNTRIES` named by `Intl.DisplayNames`),
  `ecrCheckerLabels(t)`, `currencyConverterLabels(t)`.
- `types.ts`: label prop types of the client components.

## Rules

- ECR facts come only from reviewed site content: `COUNTRIES[].ecr` (seo-landing) and the /before-you-fly sources.
  A destination without a reviewed country page, or with its ECR flag off, always says "check on eMigrate". Every
  finding shows its official source link (emigrate.gov.in or mea.gov.in).
- The converter reuses the offer checker rates (`getPublicRates`, `approxInrMinor`, `formatRateInr`, `isRateOld`):
  one currency at a time, never added, result rounded to the nearest 100 rupees with the rate date and the bank-rate
  note; an "old rate" warning after `OFFER_RATE_OLD_DAYS`.
- Adding a tool: add one line to `WORKER_TOOLS` and `tool.<id>.title` / `tool.<id>.text` in en, hi and te. The page's
  switch must already be in `src/config/feature-paths.ts`.

## Owner review

- Hindi and Telugu strings in `src/i18n/messages/{hi,te}/worker-tools.json` need a native-speaker review (all keys;
  the most important are `ecr.verdict.*`, `ecr.finding.*`, `neverPay` and `currency.*`).
- The checker wording (`ecr.finding.*` in English) should be compared once with emigrate.gov.in by the office; then
  update `ECR_REVIEWED_ON` in `ecr.ts`.

## Docs to add

USER_GUIDE, "Worker tools":

> **Free tools for workers (/tools).** One page lists every free tool for workers: emigration clearance check, offer
> letter checker, verify our staff, Gulf money to rupees, before you fly, practice tests, preparation guide, Arabic
> for work, worker stories, send your CV, book a trade test, ask us to call you and refer a friend. A tool appears
> only while it is switched on. The page is in English, Hindi and Telugu and can be printed.
>
> **Do I need emigration clearance (ECR)? (/tools/emigration-clearance).** Three questions: passport type (ECR, ECNR,
> don't know), country, and visa type. The answer is shown in plain words, each point with a link to the official
> eMigrate or Ministry of External Affairs page. For a country we have no checked page for, or when the worker does
> not know the passport type, it says to check on eMigrate. A visit or tourist visa for work always shows "Do not
> travel on a visit or tourist visa to work". Nothing is sent or saved.
>
> **Gulf money to rupees (/tools/currency-converter).** Type an amount in AED, SAR, QAR, OMR, KWD or BHD (only the
> currencies with a rate) to see about how many rupees it is, rounded to the nearest 100 rupees, with the date the
> rate was set. Nothing is sent or saved.

ADMIN_GUIDE, Website controls:

> Three switches in Website controls: **Worker tools page** (`site.worker_tools`, /tools and its header and footer
> links), **Do I need emigration clearance (ECR)? checker** (`site.ecr_checker`) and **Gulf currency to rupees
> converter** (`site.currency_converter`). The converter uses the exchange rates typed on **Offer letter checker**
> (/admin/offer-check); while no rate is set the converter page is not found and its card is hidden on /tools.
> Update the rates there; a rate older than 30 days shows an "old rate" warning to workers.

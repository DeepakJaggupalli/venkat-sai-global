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

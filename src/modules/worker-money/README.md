# worker-money

Two free worker tools on the public site, English / Hindi / Telugu (`?lang=`, the worker-tools pattern), no schema,
no form posts, nothing stored or sent: everything runs in the browser.

- `/tools/savings-planner` (switch `site.savings_planner`): salary in one Gulf currency, monthly costs (room, food,
  phone, transport, other), money sent home, an optional goal and planned months. Shows the costs, the saving per
  month, totals over the months and the months to the goal. Hub card `savings` (group prepare).
- `/tools/photo-checker` (switch `site.photo_checker`; scan mode `site.photo_checker_scans`): a passport photo or a
  document scan checked for file type, pixel size, file size and orientation. Hub card `photo_check` (group check).

Both pages show the worker-tools never-pay line, the shared print rules (`toolsPrintCss`) and a link to the hub while
`site.worker_tools` is on. Both are Website text scopes (`worker-money`): the owner can edit every word.

## Public API

- `savings.ts` (client-safe, pure): `SAVINGS_COST_KEYS`, `MAX_PLAN_MONTHS` (120), `MAX_GOAL_AMOUNT` (1 crore, major
  units), `parseGoalInput(raw, currency)`, `parseMonthsInput(raw)`, `planSavings(input)` -> `SavingsPlan`
  (`costsMinor`, `sentHomeMinor`, `savingMinor`, `overspent`, totals over the months, `monthsToGoal` as a number,
  `"never"` or null, and the about-rupee figures), `splitMonths(total)`. Monthly fields reuse `parseAmountInput` of
  `offer-check/rules.ts` (up to `MAX_MONTHLY_AMOUNT`).
- `photo-rules.ts` (client-safe, pure): `PHOTO_CHECK_MODES`, `PHOTO_TYPES`, `acceptFor(mode)`,
  `limitsFor(mode, limits)`, `checkPhotoFile(mode, facts, limits)` ->
  `{ checks: { key, status: ok | warn | problem, reason }[], overall }`, `formatFileSize(bytes, intlLocale)`.
- `sources.ts` (server-only): `PHOTO_OFFICIAL_LINKS` (Passport Seva from `travel-documents/sources.ts`, eMigrate from
  the before-you-fly sources: links only), kept off the client bundle.
- `i18n.ts` (server-only): `getWorkerMoneyT(lang)` (worker-money namespace wrapped by `overrideT`),
  `getPhotoLimits()` (the four `photo_check.*` settings), `savingsPlannerLabels(t)`, `photoCheckerLabels(t)`.
- `types.ts`: `PlannerRate`, `SavingsPlannerLabels`, `PhotoCheckerLabels`.

Client components: `src/components/public/worker-money/{savings-planner,savings-result,photo-checker}.tsx`.
Routes: `SAVINGS_PLANNER_PATH`, `PHOTO_CHECKER_PATH` in `src/modules/worker-tools/registry.ts`.

## Money rules

- All arithmetic in the minor units of ONE Gulf currency. Rupee figures are single conversions with
  `approxInrMinor` at the exchange rates the owner types on /admin/offer-check (`getPublicRates`), rounded to the
  nearest 100 rupees, labelled "about", with the rate's date and the old-rate note (`isRateOld`). Rates are never
  fetched or invented. A Gulf amount and a rupee amount are never added.
- With rates set, only currencies with a rate are offered and the goal is in rupees. With no rate set, every Gulf
  currency is offered, there is no rupee figure and the goal is in the salary currency.
- No salary is pre-filled or suggested; no "you will earn" claims. There is no agent-fee cost line (workers never pay
  for a job); the page links /safe-recruitment while that page is on.

## Photo rules

- The limits are the office's own guidance (settings home, group "Photo checker"): `photo_check.photo_min_px` (600),
  `photo_check.photo_max_kb` (1024), `photo_check.scan_min_px` (1000), `photo_check.scan_max_kb` (2048). The page
  never states an official size: it says Passport Seva, eMigrate and embassies state their own rules and links them.
- Photo: JPEG/PNG, width and height >= min (problem when smaller), file size <= max, upright (warn when landscape).
  Scan: JPEG/PNG/PDF, short side >= min (warn when smaller: may be hard to read), file size <= max; a PDF gets the
  type and size checks only.
- The file is read with `createImageBitmap` (or an `<img>` decode) and previewed from a `blob:` URL that is revoked
  when the file changes, is cleared or the page closes. No upload, no `FileUpload`, no files module, no storage.

## Owner review

- Hindi and Telugu in `src/i18n/messages/{hi,te}/worker-money.json` and the four new `tool.savings.*` /
  `tool.photo_check.*` lines of `worker-tools.json` were written by developers and need a native-speaker review
  (all keys).

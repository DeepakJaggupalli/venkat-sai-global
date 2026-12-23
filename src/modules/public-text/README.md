# public-text (Website text)

Staff replace the designed text of public pages (headings, intros, buttons) in English, Hindi and Telugu on
`/admin/content/text`. Overrides sit on top of the code text: no override = the code text. Draft, preview on the real
page, publish, revert to the original, history per text. CMS-managed text (homepage hero and sections, pages, site
settings) stays in Content.

Switches: `site.text_overrides` (master: off = no override is read and the admin pages are "not found"),
`site.text_overrides_heroes` (page heroes), `site.text_overrides_landing` (body of /employers, /partners, /agencies,
/institutions), `site.text_overrides_help_pages` (headings on /contact and /faqs), `site.text_preview` (staff draft
preview). Setting:
`public_text.preview_minutes`. Permissions: content.view (view), content.edit (save drafts), content.publish (publish,
publish all, revert, discard).

## Files
- `scopes.ts` (client-safe): `EDITABLE_SCOPES` (namespace scopes, `page:<path>` hero scopes and `page:<path>` body
  scopes `BODY_SCOPES`, each with a label and public paths), `findScope`, `scopeFromParam`, `scopeHref`, `historyHref`,
  `keySection`, `sectionLabel`, `isLockedKey`, `placeholdersOf`, `heroScopeForPath`.
- `landing.ts` (client-safe): `flattenLandingCopy` (a `LandingCopy` and the page's own sections as flat keys),
  `applyLandingText`, `applySectionText`, `LANDING_LABEL_DEFAULTS` (the English section labels of `LandingPage`).
- `schemas.ts` (client-safe): zod schemas, `cleanText`, `placeholderProblem`.
- `catalogue.ts`: code text of a key (`codeText`, `codeTextShown`, `scopeKeys`, `hasKey`).
- `queries.ts`: `listScopeSummaries`, `loadScopeTexts`, `loadTextHistory`.
- `service.ts`: `saveDraft`, `publishText`, `publishScopeDrafts`, `revertText`, `discardDraft` (row locks, history row,
  audit `public_text.<action>` with scope, key and locale only).
- `preview.ts`: signed cookie `vsg_text_preview`, `startPreview`, `endPreview`, `previewUntil`.
- `runtime.ts` (public pages): `overrideT`, `overrideEach`, `overrideMarketingT`, `heroOverrides`, `bodyText`,
  `loadLiveOverrides`.
  Must not import `@/i18n/server` (getT loads it with a dynamic import).
- `actions.ts`: the Server Actions of the admin pages.

## Where the overrides apply
- `getT` (src/i18n/server.ts) for the editable namespaces (talent-jobs and talent-training: also in the People Portal).
- `getMarketingT`, `getSafetyT`, `getStaffCheckT` (staff-check and public-safety), `getCallbackT`, `getOfferCheckT`,
  `getWorkerToolsT`. Sync builders (`callbackT(locale)` and friends, used by background work) keep the code text.
- Wave 16: `loadTelegramT` (worker-telegram: the bot's replies and the alerts it sends; the link uses `getT`),
  `getCareT` (worker-care: the check-in page, help numbers, portal card and phone push) and `scannerFor`
  (worker-scanner labels). The sync `telegramT`, `careTranslator` and `scannerLabels()` keep the code text; the
  Telegram stop words are always read from the code.
- `PageHero`: plain-string title, eyebrow and intro of the listed English pages, only while the page passes exactly the
  recorded original (`HeroScope.original`). Keep that text in step when a page's hero changes in code.
- Body scopes: `/employers`, `/partners`, `/agencies`, `/institutions` (`const tx = await bodyText("page:/employers")`,
  then `applyLandingText(COPY, tx)` and `applySectionText(SECTIONS, tx)`), `/contact` and `/faqs` (`tx("hero.title")`).
  The original is read from `src/content/page-text`, the same constants the pages render, so it never drifts. Keys:
  `hero.*`, `primary.label`, `secondary.label`, `highlights.<n>`, `steps|benefits.title|intro|<n>.title|<n>.description`,
  `eligible.title|intro|<n>`, `section.<id>.*`, `cta.*`, `labels.<name>`, `breadcrumb` (n from 1; hrefs, ids, icons
  and photos are never keys). A path has a hero scope or a body scope, never both.

Language rules: the visitor's language override, else the English override (fallback, as for code text), else the code
text. Odia and Arabic keep the code text on translated pages. If the tables cannot be read, pages show the code text.

## Rules
Plain text only (no HTML tags, control characters removed, at most 2000 characters, never blank); an override keeps
exactly the `{placeholders}` of the code text; the no-fee keys of public-safety and the body lines that state the
promise, with the title of their card (`isLockedKey`), stay non-blank. History
`value` is the text after the action, except for `draft_saved` / `draft_discarded` where it is the draft concerned;
`previousValue` is always the live text before the action.

# public-text (Website text)

Staff replace the designed text of public pages (headings, intros, buttons) in English, Hindi and Telugu on
`/admin/content/text`. Overrides sit on top of the code text: no override = the code text. Draft, preview on the real
page, publish, revert to the original, history per text. CMS-managed text (homepage hero and sections, pages, site
settings) stays in Content.

Switches: `site.text_overrides` (master: off = no override is read and the admin pages are "not found"),
`site.text_overrides_heroes` (page heroes), `site.text_preview` (staff draft preview). Setting:
`public_text.preview_minutes`. Permissions: content.view (view), content.edit (save drafts), content.publish (publish,
publish all, revert, discard).

## Files
- `scopes.ts` (client-safe): `EDITABLE_SCOPES` (namespace scopes and `page:<path>` hero scopes, each with a label and
  public paths), `findScope`, `scopeFromParam`, `scopeHref`, `historyHref`, `keySection`, `isLockedKey`,
  `placeholdersOf`, `heroScopeForPath`.
- `schemas.ts` (client-safe): zod schemas, `cleanText`, `placeholderProblem`.
- `catalogue.ts`: code text of a key (`codeText`, `codeTextShown`, `scopeKeys`, `hasKey`).
- `queries.ts`: `listScopeSummaries`, `loadScopeTexts`, `loadTextHistory`.
- `service.ts`: `saveDraft`, `publishText`, `publishScopeDrafts`, `revertText`, `discardDraft` (row locks, history row,
  audit `public_text.<action>` with scope, key and locale only).
- `preview.ts`: signed cookie `vsg_text_preview`, `startPreview`, `endPreview`, `previewUntil`.
- `runtime.ts` (public pages): `overrideT`, `overrideEach`, `overrideMarketingT`, `heroOverrides`, `loadLiveOverrides`.
  Must not import `@/i18n/server` (getT loads it with a dynamic import).
- `actions.ts`: the Server Actions of the admin pages.

## Where the overrides apply
- `getT` (src/i18n/server.ts) for the editable namespaces (talent-jobs and talent-training: also in the People Portal).
- `getMarketingT`, `getSafetyT`, `getStaffCheckT` (staff-check and public-safety), `getCallbackT`, `getOfferCheckT`,
  `getWorkerToolsT`. Sync builders (`callbackT(locale)` and friends, used by background work) keep the code text.
- `PageHero`: plain-string title, eyebrow and intro of the listed English pages, only while the page passes exactly the
  recorded original (`HeroScope.original`). Keep that text in step when a page's hero changes in code.

Language rules: the visitor's language override, else the English override (fallback, as for code text), else the code
text. Odia and Arabic keep the code text on translated pages. If the tables cannot be read, pages show the code text.

## Rules
Plain text only (no HTML tags, control characters removed, at most 2000 characters, never blank); an override keeps
exactly the `{placeholders}` of the code text; the no-fee keys of public-safety (`isLockedKey`) stay non-blank. History
`value` is the text after the action, except for `draft_saved` / `draft_discarded` where it is the draft concerned;
`previousValue` is always the live text before the action.

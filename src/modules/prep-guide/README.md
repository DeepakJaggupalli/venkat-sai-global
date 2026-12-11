# Interview and trade test guide (`src/modules/prep-guide`)

A free, public, printable guide for workers at `/prepare`: how the employer's interview and a trade test at Venkat
Sai work, what to bring (a tick-box list), what employers usually check, safety basics, how to answer common
questions honestly, questions to ask the employer, what a worker never pays for, and what happens after selection.
No sign-in, no form, nothing stored. No database, settings, notifications or tasks.

Switches (Settings, Modules, Website):

| Key | Name | Off |
|---|---|---|
| `site.prep_guide` | Interview and trade test guide for workers (/prepare) | `/prepare` is "page not found"; the footer row, the `/book` link, the booking confirmation and entry pass links, the trade page box, the sitemap entry and the Command Centre nav item disappear. The admin page still opens, with a switch-off notice. |
| `site.prep_guide_languages` | Interview and trade test guide in Hindi and Telugu (checked translations only) | `?lang=` is ignored: English only, with no language switch, notes or hreflang. The office can withdraw a translation at once without a developer. |

Linked pages follow their own switches (filtered with `filterLinks`/`featureForPath`): practice tests, `/book`,
`/before-you-fly`, `/arabic-for-work`, `/verify-staff`, `/verify-certificate` and `/send-cv`. `/safe-recruitment`
always shows.

## Content rules

The text is code (`english.ts`), like `/before-you-fly` and the practice tests: legal sentences need official sources
and translations need a recorded native-speaker check, which a CMS edit would bypass. The rules are in the header of
`types.ts`; `content.test.ts` enforces them on the English:

- no digits (so no statistics, salaries, durations or success rates), no `!`, no best / guarantee / certified / 100%,
  no money;
- the never-pay section says "Venkat Sai never charges candidates a placement fee" and uses the same test-fee words as
  `public-safety` `promise.noTestFee`, and links to Verify our staff and Safe recruitment;
- trade test results are a "Venkat Sai assessment", "not a government certificate" (rule 15.4);
- every sentence about eMigrate, MADAD, cyber crime, ECR, emigration clearance, PDOT or the Skill Verification
  Programme sits in a section with an official source, on an allow-listed https government host;
- switchable pages are never named in the body text, only reached through the filtered links in `labels.links`;
- `PREP_GUIDE_REVIEWED_ON` is a real date, not in the future, and shown in the review note.

The wording is hedged ("usually", "some employers") because it describes office practice that can change. When
interview days, bookings or trade tests change, re-read the guide. Re-check the official sources together with
`/before-you-fly` (`BEFORE_YOU_FLY_SOURCES` is shared, never copied).

**PDOT source (must be fixed before release):** the MSDE page in `BEFORE_YOU_FLY_SOURCES.pdot` returns HTTP 404 (also
at www.msde.gov.in, checked 2026-12-11). The working official page, checked in a browser the same day, is the
Ministry of External Affairs PDOT notice
`https://www.mea.gov.in/press-releases.htm?dtl/31697/Voluntary_PreDeparture_Orientation_Training_PDOT_programme_for_Indians_migrating_abroad_for_employment`
(MEA runs PDOT; the `pdot.mea.gov.in` portal answers only over plain http, so it cannot be cited). Updating that one
entry in seo-landing fixes `/prepare`, `/before-you-fly` and the People Portal travel checklist together.
`PREP_GUIDE_REVIEWED_ON` (2026-12-11) is the day the other four sources and the MEA page were checked; it is only true
once the entry points at the MEA page, so do not ship the guide before that. Then delete this paragraph.

## Languages (Hindi and Telugu)

The practice tests approach, reused: `PRACTICE_LOCALES` (Odia and Arabic visitors get English), `pickPracticeLocale`
(`?lang=`, then the saved language, then English; `?lang=` never writes a cookie), `TranslationReview`,
`formatReviewCode`, `LanguageSwitch`, `PracticeTranslationNote` and `PracticeLanguageMissing`. The page reuses the
practice-tests test ids `practice-translation-note` and `practice-language-missing` for those two notes.

Every word a worker reads, including the page chrome (breadcrumb, buttons, "On this page", "Source:", the notes and the
link labels), is in the typed per-language `PrepGuideText` (`english.ts`, `translations/hi.ts`, `translations/te.ts`),
so one check covers it all and TypeScript enforces completeness. There is no i18n catalogue. The only ungated
translated strings are the two "not yet available in {language}" sentences in `translations/index.ts`
(`PREP_LANGUAGE_MISSING`), shown only to a visitor who asked for that language. They are pending native-speaker review
too.

**Translation rules** (header of `types.ts`; `translations.test.ts` runs them on drafts): the same structure as the
English; every string translated; Hindi in Devanagari and Telugu in Telugu script with Western digits; every
`PREP_LATIN_TERMS` term (PPE, LOTO, ECR, PDOT, eMigrate, MADAD, CV, WhatsApp, UAE, PDF, Venkat Sai), number and
placeholder (`{date}`) kept exactly; strings ending in "." end in "।" (Hindi) or "." (Telugu), "?" and ":" are kept;
no `!`, promises (गारंटी, గ్యారంటీ, హామీ, ...) or money; meta title at most 50 and description at most 158 code points.

**Review gate** (`localise.ts`): the whole guide is one review unit per language.

| State | Meaning | Public |
|---|---|---|
| `draft` | `review: null` | No (English shown, with a "not yet available" note for a visitor who asked for it) |
| `published` | `review.code` equals `prepReviewCode(text)` and the structure matches the English | Yes |
| `stale` | the English or the translation changed after the check | No (English shown); `translations.test.ts` fails |
| `missing` | `null` in the registry | No (English shown) |

The review code is `formatReviewCode` of the first 8 hex digits of `sha256Hex(JSON.stringify([english, translation]))`,
so any change to any English or translated string (labels included) takes the language offline until it is checked
again. Both translations ship as drafts (`review: null`): they were written by the developer and are **pending
native-speaker review**.

**How to check a translation** (Command Centre, `content.view`, Website > Interview guide translations,
`/admin/content/prep-guide?lang=hi|te`):

1. Print the review sheet for the language (or read it on screen). It lists every line: part, English, translation
   and the terms to keep in English letters, starting with "What you never pay for" and the safety basics.
2. A native speaker checks every line: the same meaning, plain words workers use on site, the terms unchanged.
3. They return corrections; once made, they sign the final sheet, which carries its review code.
4. The developer records `review: { checkedOn: "YYYY-MM-DD", checkedBy: "<role, never a name>", code: "XXXX-XXXX" }` in
   `translations/<locale>.ts`. `translations.test.ts` checks the code, that the date is real and not in the future,
   and that `checkedBy` has no digits or `@`. The signed sheet stays in the office file; it is never uploaded.

**SEO.** One indexable URL per language: `/prepare`, and `/prepare?lang=hi|te` once published, each with a self
canonical; hreflang only between published languages plus `x-default` English; JSON-LD BreadcrumbList and WebPage
(`inLanguage`, `lastReviewed`). The sitemap entry and the social image are English only.

## Public API

| File | Exports |
|---|---|
| `content.ts` (client-safe) | `PREP_GUIDE_PATH`, `prepGuidePath(lang?)`, `PREP_GUIDE_REVIEWED_ON`, `PREP_SOURCES`, `PREP_SECTIONS`, `PREP_NEXT_LINKS`, `prepLinkHref(key, lang?)` |
| `types.ts` (client-safe) | `PREP_SECTION_IDS`, `PREP_LINK_KEYS`; types `PrepSectionId`, `PrepLinkKey`, `PrepSectionStyle`, `PrepQa`, `PrepSectionText`, `PrepGuideLabels`, `PrepGuideText`, `PrepGuideTranslation`, `PrepGuideRegistry`, `PrepSectionLayout` |
| `english.ts` (client-safe) | `PREP_GUIDE_TEXT` |
| `translations/index.ts` (client-safe) | `PREP_GUIDE_TRANSLATIONS`, `PREP_LANGUAGE_MISSING` |
| `glossary.ts` (client-safe) | `PREP_LATIN_TERMS`, `prepLatinTermsIn(text)`, `prepPlaceholdersIn(text)` |
| `sheet.ts` (client-safe) | `prepGuideSheetRows(english, translated \| null)`; type `PrepSheetRow` |
| `localise.ts` (server-only) | `prepGuideFingerprint`, `prepReviewCode`, `prepStructureMatches`, `prepTranslationState`, `prepTranslationStatus`, `prepGuideIn`, `prepPublishedLocales`, `prepCanonicalPath`, `prepLanguageAlternates`; types `PrepTranslationState`, `PrepTranslationStatus`, `ShownPrepGuide`, `PrepLanguageAlternates` |
| `i18n.ts` (server-only) | `resolvePrepLanguage(param)`, `prepLanguageMissing(locale)` |

`test-fixtures.ts` is test-only (a string walker and a small English/Telugu fixture).

Other features may link to the guide with `prepGuidePath(lang)` from `content.ts` (client-safe), while
`featureOn("site.prep_guide")`, and with no personal data in the URL. `?lang=te` is always safe: the page shows
English with a note until Telugu is checked.

## Where it is used

- Page and social image: `src/app/(public)/prepare/` (print stylesheet: no site chrome, breadcrumbs, language switch,
  side links or hero photo; tick boxes on "What to bring"; official link addresses printed after their names).
- Components (`src/components/public/prep-guide/`): `PrepGuideBody` and `PrepReviewNote` (pure, synchronous),
  `PrepGuideLink` (`link` on `/book`, the booking confirmation and the entry pass of interview and trade test dates,
  never training seats; `box` on every `/trade-jobs/[trade]` page). Links carry only the date's kind, never a code.
- Command Centre: `src/app/admin/content/prep-guide/` (status per language, printable review sheet), the Website nav
  item "Interview guide translations" and the portal guide section `prep-guide-translations`.
- Footer row (`footer-prep-guide`, its own switch) and the sitemap (`/prepare`, English).

Not linked yet (later, small changes): the interview and assessment emails/SMS (a `{{#prepareUrl}}` block), the People
Portal interviews page, and a `{guide_link}` placeholder in the WhatsApp templates (wave 4 integration step). The guide
deliberately does not link to the People Portal "interview preparation" career-service request.

## Docs to add

- `docs/ADMIN_GUIDE.md`, after the "Practice test translations" bullet: "- **Interview and trade test guide**
  (`/prepare`, switch `site.prep_guide`; Hindi and Telugu `site.prep_guide_languages`; review sheet
  `/admin/content/prep-guide`, `content.view`): a free printable guide for workers. It is linked from /book, from
  interview and trade test booking confirmations and entry passes, from trade pages and from the footer. Hindi or
  Telugu goes live only after a native speaker signs the review sheet and the developer records its code; any later
  change to the English or the translation takes it offline until it is checked again."
- `docs/SCHEMA_NOTES.md` (optional): "The interview and trade test guide (`site.prep_guide`,
  `site.prep_guide_languages`) adds no tables."
- Feature switch list: `site.prep_guide` and `site.prep_guide_languages` (Website, default on).

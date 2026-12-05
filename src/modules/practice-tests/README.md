# Practice tests (`src/modules/practice-tests`)

Free public practice tests for trades: `/practice-tests` (every test as a card) and `/practice-tests/[slug]` (one
test). Switches: `site.practice_tests` (the pages) and `site.practice_tests_languages` (Hindi and Telugu, see
below). No login and nothing is stored on the server: the quiz is marked in the browser.

The questions live in code, one `PracticeTest` per file in `questions/<slug>.ts`, listed in `content.ts`. The content
rules are in `types.ts`; `content.test.ts` checks the shape (unique slugs and question ids, 10 to 15 questions, four
different options, one valid correct index, explanations of one or two sentences, search snippet lengths, and trade
slugs that exist under `/trade-jobs`). It also fails if the right answer is the single longest option in more than
half of a test's questions: wrong options should be real misconceptions of a similar length, not jokes, so the score
cannot be won by picking the longest answer.

## Languages (Hindi and Telugu)

The pages are offered in English, Hindi and Telugu (`PRACTICE_LOCALES`). Odia and Arabic visitors get English: there
is no trade reviewer for them.

**Which language a visitor sees** (`i18n.ts`, `resolvePracticeLanguage`), as on `/`, `/candidates` and
`/safe-recruitment`:

1. `?lang=` (the on-page switch or a shared link). It never writes a cookie, so the saved preference is unchanged. An
   explicit `?lang=or|ar` gives English and does not fall through to the saved language. A value that is not a public
   language is ignored.
2. The saved language (`vsg_public_locale`, then `vsg_locale`, also set from the profile on sign-in).
3. English.

A test is shown in Hindi or Telugu only while its translation is **published** (below); otherwise the page is English
with a short "not yet available in {language}" note written in the language asked for. The index page uses a language
only when at least one test is published in it; cards for tests not yet checked stay English with an "English only"
badge. Links on the pages carry `?lang=` only when the visitor picked it explicitly. The trade-page box, `/book` link,
footer and sitemap keep linking to the bare URL (`practiceTestPath(slug)` with one argument).

While `site.practice_tests_languages` is off, `?lang=` is ignored and the pages are English with no switch, notes or
hreflang. The Command Centre sheets keep working (with a switch-off notice), so the office can check translations
before turning languages on. Default on is safe because nothing is public until it is checked.

**Where the text lives.** Question content: `translations/<locale>/<slug>.ts`, one `PracticeTestTranslation` per test
and language, keyed by the English question id and registered in `translations/index.ts`. Options keep the English
order and there is no correct index: marking always uses the English test. The headings, buttons and notes around the
questions are in the `practice-tests` i18n catalogue (`src/i18n/messages/{en,hi,te}/practice-tests.json`,
server-only); client components get plain-string labels (`src/components/public/practice-tests/labels.ts`).

**Translation content rules** (header of `types.ts`; enforced by `translations.test.ts`, which runs on drafts too):

- Every English question has a translation and nothing else; questions end with `?`; four different, non-empty
  options; explanations of one or two sentences ending with `।` (Hindi) or `.` (Telugu).
- Hindi text has Devanagari and no Telugu; Telugu text has Telugu and no Devanagari; Western digits only.
- Every glossary term (`LATIN_TERMS` in `glossary.ts`: MIG, TIG, SMAW, WPS, ASME, 6G, MCB, RCD, PPE, LOTO, R-22, ...)
  and every number with its unit ("12 V", "45") in an English field appears verbatim in the same translated field.
  When the English tests gain a new abbreviation, the glossary test fails until it is added to `LATIN_TERMS`.
- No `!`, no "best / guarantee / certified / 100%" (or गारंटी, గ్యారంటీ, హామీ), no money; the right answer is not the
  longest option in most questions; meta title at most 50 and meta description at most 158 code points.
- Other trade words are written the way workers say them on site, in a plain spoken register.

**Review gate.** A translation is public only after a native speaker who knows the trade has checked it:

| State | Meaning | Public |
|---|---|---|
| `draft` | `review: null` | No (English shown) |
| `published` | `review.code` equals the current review code and every question is translated | Yes |
| `stale` | the English questions or the translation changed after the check | No (English shown); `translations.test.ts` fails |
| `missing` | no file for that test and language | No (English shown) |

The review code is an FNV-1a fingerprint (`XXXX-XXXX`) of the English questions with their answer key plus the whole
translation (`translationFingerprint`, `reviewCode`). The English meta title, description, summary and trades are not
part of it. All 16 translations ship as drafts (`review: null`) until the office records the first checks.

**How to check a translation** (Command Centre, `content.view`, under Website, Practice test translations):

1. Open `/admin/content/practice-tests`, pick the test and language, and print the review sheet (or read it on
   screen). It shows English next to the translation, the right answer marked in both columns, and the terms that
   must stay in English letters.
2. A native speaker who knows the trade checks that each question means the same, exactly one option is right and it
   is the marked one, the words are the ones used on site, and the explanation is accurate.
3. They return corrections; once made, they sign the final sheet, which carries its review code.
4. The developer records `review: { checkedOn: "YYYY-MM-DD", checkedBy: "<role, never a name>", code: "XXXX-XXXX" }`
   in the translation file. `translations.test.ts` checks that the code matches, the date is real and not in the
   future, and `checkedBy` has no digits or `@`. Keep the signed sheet in the office file (it is not uploaded).

The page text is checked the same way on `/admin/content/practice-tests/page-text?lang=hi|te`; the catalogue is not
review-gated, as for other catalogues.

**SEO.** One indexable URL per language: bare for English, `?lang=hi|te` for a published translation, each with a self
canonical, hreflang alternates only between published languages plus `x-default` English, and JSON-LD `inLanguage`.
A request for an untranslated test or an unsupported language has the English canonical. The sitemap and social
images stay English.

## Public API

| File | Exports |
|---|---|
| `content.ts` | `PRACTICE_TESTS`, `PRACTICE_TESTS_PATH`, `practiceTestPath(slug, lang?)`, `practiceTestsIndexPath(lang?)`, `practiceTestBySlug(slug)`, `practiceTestsForTrade(tradeSlug)` (the trade's own test first, then the tests for every trade) |
| `score.ts` | `scorePracticeTest(questions, answers)`, `scoreBand(correct, total)`, `practiceShareText(template, { correct, total })`; types `PracticeAnswers`, `PracticeScore`, `QuestionResult`, `ScoreBand` |
| `types.ts` | `PracticeTest`, `PracticeQuestion`, `PracticeTestTranslation`, `PracticeQuestionTranslation`, `TranslationReview`, `PracticeTranslationRegistry` |
| `locales.ts` | `PRACTICE_LOCALES`, `TRANSLATED_PRACTICE_LOCALES`, `isPracticeLocale`, `isTranslatedPracticeLocale`; types `PracticeLocale`, `TranslatedPracticeLocale` |
| `glossary.ts` | `LATIN_TERMS`, `latinTermsIn(text)`, `numberTokensIn(text)` |
| `localise.ts` | `translationFingerprint`, `formatReviewCode`, `reviewCode`, `translationState`, `findTranslation`, `practiceTranslationStatus`, `localisePracticeTest`, `practiceTestIn`, `publishedLocales`, `offeredLocales`, `practiceCanonicalPath`, `practiceLanguageAlternates` (each lookup takes an optional registry for tests) |
| `translations/index.ts` | `PRACTICE_TRANSLATIONS` |
| `i18n.ts` (server-only) | `pickPracticeLocale(param, saved)`, `resolvePracticeLanguage(param)`, `practiceTranslator(locale)`, `practiceQuizLabels(t, { title, shareUrl })`, `practiceNoteLabels(t)`, `practiceNextStepLabels(t)` |

All files except `i18n.ts` are client-safe and pure.

## Where it is used

- Pages and social images: `src/app/(public)/practice-tests/`.
- Components (`src/components/public/practice-tests/`): `PracticeQuiz` (client; `labels` and `locale` props),
  `PracticeOnlyNote`, `PracticeNextSteps` (book a trade test while `site.bookings` is on, send your CV while
  `site.quick_apply` is on), `PracticeTranslationNote` (checked on {date}, link to the English version),
  `PracticeLanguageMissing`, `TradePracticeTests` (box on `/trade-jobs/[trade]`, English), `PracticeTestsLink` (on
  `/book`, English). The language switch is `src/components/public/language-switch.tsx` with `locales`.
- Command Centre: `src/app/admin/content/practice-tests/` (status table, review sheet per test and language, page
  text sheet), the Website nav item "Practice test translations" and the guide section "Practice tests in Hindi and
  Telugu".
- `src/app/sitemap.ts` and the footer link. Sitemap entries, the footer link and the boxes disappear while the switch
  is off.

## Analytics

Consent-aware first-party events through `track()`: `form_started { formId: "practice_test", test, lang }` on the
first answer and `form_submitted { formId: "practice_test", test, lang, band }` on submit, where `lang` is the
language the questions were shown in (`en`, `hi` or `te`) and `band` is `0-49`, `50-79` or `80-100`. Answers and exact
scores are never recorded. The event vocabulary in `src/modules/analytics/events.ts` has no
`practice_test_completed`; add it there first if a dedicated event is wanted.

## Adding a test

1. Write `questions/<slug>.ts` (ids `<slug>-1`, `<slug>-2`, …; `trades` lists the `/trade-jobs` trade slugs it suits).
2. Add it to `PRACTICE_TESTS` in `content.ts`.
3. Optionally add `translations/{hi,te}/<slug>.ts` with `review: null` and register them in `translations/index.ts`.
4. Run `npx vitest run --project unit src/modules/practice-tests`.

Editing an English question later turns its checked translations `stale` (English is shown) until they are checked
again.

## Docs to add

- `docs/ADMIN_GUIDE.md`, Website: "Practice test translations (`/admin/content/practice-tests`, `content.view`): which
  Hindi and Telugu practice tests are live, a printable review sheet per test and language, and the page text sheet.
  A translation goes live only after a native speaker who knows the trade signs its sheet and the developer records
  the review code."
- Feature switch list: `site.practice_tests_languages`, "Practice tests in Hindi and Telugu (checked translations
  only)", default on.

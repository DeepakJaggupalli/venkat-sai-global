# Practice tests (`src/modules/practice-tests`)

Free public practice tests for trades: `/practice-tests` (every test as a card) and `/practice-tests/[slug]` (one
test). Switch: `site.practice_tests`. No login and nothing is stored on the server: the quiz is marked in the browser.

The questions live in code, one `PracticeTest` per file in `questions/<slug>.ts`, listed in `content.ts`. The content
rules are in `types.ts`; `content.test.ts` checks the shape (unique slugs and question ids, 10 to 15 questions, four
different options, one valid correct index, explanations of one or two sentences, search snippet lengths, and trade
slugs that exist under `/trade-jobs`). It also fails if the right answer is the single longest option in more than
half of a test's questions: wrong options should be real misconceptions of a similar length, not jokes, so the score
cannot be won by picking the longest answer.

## Public API (client-safe, pure)

| File | Exports |
|---|---|
| `content.ts` | `PRACTICE_TESTS`, `PRACTICE_TESTS_PATH`, `practiceTestPath(slug)`, `practiceTestBySlug(slug)`, `practiceTestsForTrade(tradeSlug)` (the trade's own test first, then the tests for every trade) |
| `score.ts` | `scorePracticeTest(questions, answers)`, `scoreBand(correct, total)`, `practiceShareText({ title, correct, total, url })`; types `PracticeAnswers`, `PracticeScore`, `QuestionResult`, `ScoreBand` |
| `types.ts` | `PracticeTest`, `PracticeQuestion` |

## Where it is used

- Pages and social images: `src/app/(public)/practice-tests/`.
- Components (`src/components/public/practice-tests/`): `PracticeQuiz` (client), `PracticeOnlyNote`,
  `PracticeNextSteps` (book a trade test while `site.bookings` is on, send your CV while `site.quick_apply` is on),
  `TradePracticeTests` (box on `/trade-jobs/[trade]`), `PracticeTestsLink` (on `/book`).
- `src/app/sitemap.ts` and the footer link. Sitemap entries, the footer link and the boxes disappear while the switch
  is off.

## Analytics

Consent-aware first-party events through `track()`: `form_started { formId: "practice_test", test }` on the first
answer and `form_submitted { formId: "practice_test", test, band }` on submit, where `band` is `0-49`, `50-79` or
`80-100`. Answers and exact scores are never recorded. The event vocabulary in `src/modules/analytics/events.ts` has no
`practice_test_completed`; add it there first if a dedicated event is wanted.

## Adding a test

1. Write `questions/<slug>.ts` (ids `<slug>-1`, `<slug>-2`, …; `trades` lists the `/trade-jobs` trade slugs it suits).
2. Add it to `PRACTICE_TESTS` in `content.ts`.
3. Run `npx vitest run --project unit src/modules/practice-tests`.

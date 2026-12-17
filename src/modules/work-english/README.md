# work-english

"English for work" (`/tools/english-for-work`): English words and short phrases for safety, every day at work and
twelve trades, with the Hindi and Telugu meaning and the English sound in Devanagari and Telugu letters. Printable
(whole page or one trade with `?trade=<slug>`) and, while its switch is on, flashcard practice in the browser. Public,
no sign-in, no form, nothing stored, no analytics with content.

## Public API

| File | Exports |
|---|---|
| `content.ts` (client-safe) | `ENGLISH_FOR_WORK_PATH` (re-exported from the worker-tools registry, the one source), `WORK_ENGLISH_TRADES`, `TradeSlug`, `WorkWord`, `WorkWordGroup`, `WORK_WORD_GROUPS`, `isWorkEnglishTrade(value)`, `groupsFor(trade)` |
| `i18n.ts` (server-only) | `workEnglishT(locale)`, `getWorkEnglishT(lang)` (wrapped with `overrideT(..., "worker-english", locale)`, so Website text can edit the page words), `wordTableLabels(t)`, `flashcardLabels(t)` |
| `types.ts` | `WordTableLabels`, `FlashcardWord`, `FlashcardLabels` |

Components: `src/components/public/work-english/` (`WordGroupSection` server table, `Flashcards` client, `TradePicker`
links). Page: `src/app/(public)/tools/english-for-work/` (page + Open Graph image). Hub card: `work_english` in
`WORKER_TOOLS` (group "prepare").

## Switches and settings

- `site.work_english`: the page (`requireFeature`), its card on `/tools` and its sitemap row (both via `featureForPath`).
- `site.work_english_flashcards` (parent `site.work_english`): the flashcard block. Off: the word tables and print only.
- `work_english.flashcards_per_round` (settings home, group "English for work", 5 to 50, default 10): cards in one round.
- Links on the page follow their own switches through `filterLinks`: trade jobs pages (`site.landing_pages`), practice
  tests, preparation guide and the tools hub.

## Content rules

- Safety first, then every day at work, then one group per trade. Trade slugs are `TRADES` slugs of
  `src/modules/seo-landing/registry.ts`; the trade names shown come from there (no second trade list).
- Plain everyday meanings, not dictionary translations; short phrases; no money amounts, salaries, promises, brand
  names or "best". Rules that differ by site (for example scaffold tag colours) are left to the supervisor.
- The page words (headings, buttons, notes) are in the `worker-english` namespace (en, hi, te) and editable in Website
  text. The word lists are code content and are not edited there.

## Owner review

Developers wrote every Hindi and Telugu meaning and every "Say it" spelling in `content.ts`, and the Hindi and Telugu
page words in `src/i18n/messages/{hi,te}/worker-english.json`. None has been checked by a native speaker yet, so the
page shows no "checked on" date. Before promoting the page, ask a Hindi speaker and a Telugu speaker (ideally people
who have worked on a Gulf site) to read every row, in particular the trade words (pipe fitter, fabricator, scaffolder,
rigger, painter-blaster), and correct `content.ts`.

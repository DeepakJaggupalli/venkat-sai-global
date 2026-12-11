# Worker stories (`src/modules/worker-stories`, switch `site.worker_stories`)

Placed workers write a short story about their work abroad, in their own words and language (English, Hindi or
Telugu), from the People Portal or from their private check-in link. Staff read every story before it goes on the
website, choose the pages it shows on (`/stories`, the trade page, the country page) and may fix spelling only. Any
other wording change is a suggestion the worker must accept. The worker can change how the name and photo show, and
can withdraw the story at any time: the text, name and photo are erased at once.

Nothing on the website is written by staff. No ratings, salaries or figures from our records appear with a story.

## Table (`src/db/schema/worker-stories.ts`, layer 46, migration 0019)

`worker_stories`: one row per story. Statuses `pending → awaiting_worker → approved | rejected | withdrawn` (see
`nextStoryStatus` in `rules.ts`). Checks in the database:

- `withdrawn_chk`: a withdrawn story keeps no text, first words, name or photo, and no placement.
- `proposal_chk`: `awaiting_worker` if and only if `proposed_text` is set.
- `photo_chk`: `show_photo` needs `photo_file_id`.
- `trade_page_chk`, `country_page_chk`: a placement needs its slug or country code.
- `worker_stories_active_cv_uq`: one pending, awaiting_worker or approved story per CV.

Photos are files with purpose `worker_story_photo` (private, staff view `candidates.manage`). The public sees them only
through `GET /stories/photo/<storyId>?variant=thumb|md`, which serves the photo only while the story is public with
`show_photo`, the switch is on and the file's malware scan is `clean` or `not_scanned` (the `/media` rule: never while
the scan is pending, failed or quarantined; cards then show no photo). `no-cache`, ETag, `X-Robots-Tag: noimageindex`.

## Files

| File | What |
|---|---|
| `rules.ts` | Pure rules (client-safe): limits, paths, status moves, tabs, names (`displayNameFor`, `initialsOf`), typo-only check (`isTypoOnlyEdit`, `isLikelyTypo`), numbers and money (`addsNumbers`, `mentionsMoney`), `changedWords`, the worker's "See it on the website" link (`storyViewHref`) |
| `placement.ts` | Trade and country pages from the landing-page registry: `guessTradeSlug`, `storyPagePaths` |
| `schemas.ts` | zod schemas. Worker messages are catalogue keys (`error.story_short`); staff messages are English |
| `types.ts` | `PublicStory`, `OwnStory`, `StoryOwnerView`, staff list and detail types |
| `i18n.ts` | `worker-story` catalogue helpers: labels for every worker component, WhatsApp texts |
| `queries.ts` | Public reads (switch checked first): `listPublicStories`, `storiesForTradePage`, `storiesForCountryPage`, `countPublicStories` (optionally per trade or country), `publicStoryPhoto`; `storyViewTarget` (the page that shows a worker's card); `storyWeekSummary(from, to)` for the owner report; `accountStoriesWhere` and `storiesForExport(userId)` for data requests |
| `worker.ts` | The worker's side: `getStoryOwnerView`, `storyHomeState`, `checkinHasStory`, `submitStory`, `setStoryChoices`, `answerStoryWording`, `withdrawStory`, `withdrawStoriesOfUser` (account erasure) |
| `service.ts` | Staff (`candidates.manage`): counts, lists, detail, `decideStory`, `fixStoryTypos`, `proposeStoryWording`, `setStoryPlacement`, `removeStoryPhoto`, the CV card and `storyWhatsappHref` (also needs `candidates.view_contact`) |
| `actions.ts`, `worker-actions.ts` | Server actions (staff, worker). Services return the public `paths`; actions revalidate them |
| `retention.ts`, `tasks.ts` | Daily task `worker_stories.daily` |

## Who may write

The writer is worked out on the server for every page, action and upload, never from ids in the request:

- People Portal: an adult account with a VERIFIED phone. The CV is the latest one with that number (departed first).
  Minors and unverified phones get a clear message, not a form.
- Check-in link (`/checkin/<code>/story`): the CV behind the 12-character code. The check-in page shows the story card
  from the 30-day check-in on, or whenever the CV already has a story.
- Only CVs at stage `departed` may send a story; one active story per CV.

## Flows

1. **Send** (`POST /stories/submit`, multipart, same origin, body limit): honeypot, rate limits (per network 10 in 10
   minutes and 40 a day; per CV 5 an hour), optional photo (JPG, PNG or WebP, at most 4 MB after the browser shrinks
   it; stored with metadata stripped). The consent text version `STORY_CONSENT_VERSION` is kept on the row and, for
   accounts, in the consent ledger (`testimonial_publication`). Staff get `story.received` without the text or name.
2. **Review** (`/admin/reviews/stories`, tabs To approve, Waiting for the worker, On the website, Approved not shown,
   Closed): approve with pages (pinned only on `/stories`), reject with a private note (taken off every page). The
   first time a story becomes public, `published_at` is set and the account gets `story.published`.
3. **Fix spelling** (`fixStoryTypos`): refused unless every change looks like a slip of the keyboard: case,
   punctuation, a split or joined word, an added or removed filler word (a, the, to…), or a changed word with the same
   first letter and one edit (two for long words; swapped neighbouring letters count as one). Never a number, an
   amount or a negation. This is a guard, not a guarantee: a one-letter change that makes another real word
   (hate → have) cannot be told apart without a dictionary, so the staff page says to fix spelling only. The first
   words are kept for staff; the card says "corrected spelling".
4. **Suggest a change** (`proposeStoryWording`, only before the first approval): may drop numbers but never add or
   change one. The account gets `story.confirm_wording`; staff can also send the check-in link on WhatsApp
   (`/admin/reviews/stories/ask/<cvId>?kind=confirm`). The worker accepts (approved, "agreed to a wording change") or
   keeps their words (back to To approve). No answer in `stories.confirm_days` closes it as expired.
5. **Withdraw** (worker, any time, also while the stories or check-in switch is off): erases text, first words,
   suggestion, name and photo (soft-deleted, bytes purged by `files.purge`), clears every placement and the consent,
   and records a consent withdrawal. Staff get `story.withdrawn` if it had been public. Account erasure calls
   `withdrawStoriesOfUser`, which also takes the stories of CVs with the account's verified phone (for example one
   sent from a check-in link before the account existed); the data export lists the same stories.
6. **Ask on WhatsApp** (CV page card, `GET /admin/reviews/stories/ask/<cvId>?kind=ask|confirm`): a `wa.me` link to the
   worker's number with the story page of their latest check-in link, in the worker's language. Refused for numbers
   that opted out; the number reveal is logged (`data_access_logs`) and the ask is audited.

## Daily task `worker_stories.daily`

Runs while the switch is off too; idempotent; batches of 200.

1. Suggestions older than `stories.confirm_days` (default 21) close as expired.
2. Rejected and withdrawn rows older than `stories.closed_keep_days` (default 90) are deleted (photos soft-deleted first).
3. Story photos that no story points to are soft-deleted after a day.

## Switch off

`/stories`, the photo route, `/talent/story`, the check-in story page, the staff pages and the WhatsApp route answer
"not found" or the switched-off notice; links, cards and page sections are hidden; actions refuse, except withdrawing.
The sitemap leaves `/stories` out (`featureForPath`). `/talent/story` and `/checkin/<code>/story` stay open to a
worker who has a story, with only "Remove my story". The check-in path also needs `ops.worker_checkins` to send or
change a story (page, route and actions), and the People Portal path needs `portal.talent`.

## Tests

```
npx vitest run --project unit src/modules/worker-stories src/components/worker-stories
node scripts/test-db.mjs vsg_test_worker_stories
DATABASE_URL=postgres://postgres:postgres@127.0.0.1:5433/vsg_test_worker_stories npx vitest run --project integration src/modules/worker-stories
node scripts/test-db.mjs vsg_test_worker_stories --drop
```

## Docs to add

- `docs/ADMIN_GUIDE.md`, "Worker stories": ask a departed worker from the CV page (WhatsApp, check-in link), the five
  tabs, approve with pages and pin, reject with a private note, fix spelling only, suggest a change and ask the
  worker to confirm, remove a photo, what happens when a worker withdraws. Settings `stories.confirm_days` and
  `stories.closed_keep_days` (Settings, Worker stories).
- `docs/USER_GUIDE.md` (People Portal): "My story": who can write, languages, name style and photo, review before
  publication, suggested changes, withdrawing at any time.
- `docs/DATA_MODEL.md`: `worker_stories` (layer 46), its checks and the partial unique index; file purpose
  `worker_story_photo`.
- `docs/DPDP.md`: consent purpose `testimonial_publication` (version `2026-12`), erasure on withdrawal and on account
  erasure (also the stories of CVs with the account's verified phone), data export section `workerStories` (the same
  stories, no staff notes), retention (`closed_keep_days`, orphan photos after a day), photos served only through the
  gated route and only after the malware scan, minors refused, WhatsApp opt-out and access log, withdrawal open while
  the switches are off.
- `docs/OPERATIONS.md`: daily task `worker_stories.daily`; notifications `story.received`, `story.withdrawn`
  (staff, in-app), `story.confirm_wording` (in-app and email), `story.published` (in-app).

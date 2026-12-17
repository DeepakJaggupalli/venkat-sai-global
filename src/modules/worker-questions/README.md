# worker-questions

Moderated worker Q&A. A signed-in worker asks a general question in the People Portal (`/talent/questions`); staff
answer it privately or decline it in the Command Centre (`/admin/questions`); staff with `content.publish` may publish
a rewritten copy (no names, numbers or personal details) on `/faqs/workers`, grouped by topic, in English with optional
Hindi and Telugu typed by staff. Personal problems go to Urgent help (`/talent/need-help`) or Support, not here.
The CMS FAQs (`/faqs`, `content.faqs`) stay the main FAQ source; `/faqs` links to this page with one card.

Schema: `src/db/schema/worker-questions.ts` (migration 0025, frozen).

## Switches and settings

| Key | What it controls |
|---|---|
| `ops.worker_questions` | The whole feature: `/admin/questions` (nav item), staff actions. Off = asking, the queue and the public page are hidden; stored questions are kept. |
| `talent.worker_questions` | `/talent/questions` (nav item "Ask a question"), the ask action, the "Ask your own question" box on `/faqs/workers`, the `question.answered` notification. |
| `site.worker_questions` | `/faqs/workers` (feature path), its card on `/faqs`, its sitemap row, the "On our website" badge and link for the worker. |
| `ops.worker_questions_alerts` | The staff alert `question.received` (applied by the notifications module). |
| `worker_questions.max_open` (3, 1..10) | Questions one worker may have waiting at a time. |
| `worker_questions.keep_days` (365, 30..1095) | Keep period of the worker's own words on unpublished questions. |

Permissions: `support.view` (queue, detail; reading the worker's words is logged with `logDataAccess`, category
`support`), `support.manage` (answer, decline), `content.publish` (publish, take down), `candidates.view` (see the
asker's account name on the detail page; the list never shows names). Workers read and remove their own rows only.

## Public API

- `queries.ts`: `listMyQuestions(userId)`, `questionsForExport(userId)` (privacy export), `countQueue()`,
  `listQueue({ tab, topic }, page)`, `getQuestionDetail(ctx, id)`, `listPublishedQuestions()`.
- `service.ts`: `askQuestion(userId, input, locale)`, `removeMyQuestion(userId, id)`,
  `clearQuestionsOfUser(userId, { tx })` (privacy erasure: the same as Remove on every row), `answerQuestion`,
  `declineQuestion`, `publishQuestion`, `unpublishQuestion`, `purgeWorkerQuestions(now)`.
- `actions.ts`: staff Server Actions. The worker's actions are in `src/app/talent/questions/actions.ts` (age gate).
- `i18n.ts`: `workerQuestionsT(locale)`, `getPublicQuestionsT(lang)` (both through Website text overrides),
  `askFormLabels`, `removeLabels`, `canonicalPublicPath`.
- `rules.ts` (pure): `cleanText`, `clampMaxOpen`, `clampKeepDays`, `purgeCutoffs`, `toTranslations`, `publicWording`.

## Rules

- Ask: at most `max_open` questions waiting per worker (advisory lock per user), 5 per hour (`rateLimit`), control
  characters stripped, asked language = the portal language. Audit `worker_question.asked` (topic and language only).
- Remove: an unpublished row is deleted; a published one keeps only the staff copy (`question` and `askedByUserId` set
  to null). Audit `worker_question.removed`.
- Answer (any status) sets `answered`; only the first answer notifies the worker (`question.answered`, link
  `/talent/questions`). Decline only from `new`; the worker sees "please ask Support" and may still get an answer later.
- Publish needs status `answered`, the English question and answer, both or neither text per extra language, and the
  tick "I removed names, numbers and personal details". Take down clears `publishedAt` and keeps the copy.
- Alerts, audit metadata and logs carry topic and ids only, never the worker's words or name.

## Background task

`worker_questions.purge` (daily, no feature: a privacy task that runs while the switches are off). The keep period
counts from the last staff action (`updated_at`, which the purge does not move): questions still waiting after
`keep_days` are declined and cleared; unpublished answered or declined questions lose the worker's words after
`keep_days`; unpublished rows with no words left are deleted after `keep_days + 30`. Published rows are never touched.

## Translations

Worker-facing words are in `src/i18n/messages/{en,hi,te}/worker-questions.json` (a Website text scope). The Hindi and
Telugu words were written by the developer and await review by native speakers. The public Hindi and Telugu
questions and answers are typed by staff and labelled as such on the page.

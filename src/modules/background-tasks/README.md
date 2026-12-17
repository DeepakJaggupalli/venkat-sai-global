# Scheduled tasks (`src/modules/background-tasks`)

The control panel for recurring background tasks (`RECURRING_TASKS` in `src/server/tasks/schedule.ts`): page
`/admin/system/schedule` (system.jobs) with every task's switch or pause, last run and result, next run, the last
7 days, Run now and a run history (`/admin/system/schedule/history`).

Switches (Settings, Modules): `system.task_panel` (the page and the pauses; off = page hidden and every pause is
ignored, so tasks run on their schedule as before) and `system.task_history` (parent `system.task_panel`; records runs).

Settings: `background_tasks.history_days` (90) and `background_tasks.max_pause_days` (7), group "Background tasks",
edited on the page (settings.manage); `background_tasks.paused` (object, group "Background task pauses") is written only
by `service.ts`.

## Rules

- A task with a switch (`RECURRING_TASKS[].feature`) is turned on and off in Modules only; the page shows the switch and
  links to it. Tasks without a switch can be paused (settings.flags) for 1 to 30 days or until resumed.
- Tasks that delete old personal data (`isDeletionTask`) can only be paused for days, at most
  `background_tasks.max_pause_days`, and resume by themselves; the cap also applies if the setting is lowered later.
- Run now reuses the task queue's `runRecurringNowAction` (payload `{ manual: true, requestedByUserId }`) and works
  while a task is paused. A task whose switch is off is not offered Run now (its handler would skip it).
- `task_runs` holds ids, times, the outcome and the first line of the error only (no personal data, no stack).
  `background_tasks.cleanup` (daily, no switch) deletes rows older than `background_tasks.history_days` (min 7).

## Public API

| File | Exports |
|---|---|
| `pauses.ts` | `isDeletionTask`, `isPausableTask`, `activePauses` (pure), `loadPauses(now)`, `pausedTaskTypes(now)` (scheduler; never throws, empty while system.task_panel is off) |
| `history.ts` | `recordTaskRun(run)` (processor; never throws; RECURRING_TASKS types only, while system.task_history is on), `firstErrorLine` |
| `queries.ts` | `listScheduledTasks(now?)`, `nextRunAt` (pure), `listTaskRuns(filters, page)` |
| `service.ts` | `pauseTask(ctx, type, days \| null)`, `resumeTask(ctx, type)` (audit `system.task_paused` / `system.task_resumed`) |
| `schemas.ts` | `PAUSE_LENGTHS`, `PAUSE_LENGTH_LABELS`, `pauseTaskSchema`, `resumeTaskSchema`, `pauseDays` |
| `actions.ts` | `pauseTaskAction`, `resumeTaskAction` (system.jobs + settings.flags) |
| `tasks.ts` | `background_tasks.cleanup` |

Hooks elsewhere: `scheduler.ts` skips paused types (counted in `skippedOff`), `processor.ts` calls `recordTaskRun` after
each attempt, `system/_lib/system.ts` `runRecurringNow(type, requestedByUserId)`.

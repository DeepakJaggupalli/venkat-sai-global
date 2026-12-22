# duplicates — Duplicate CVs (finder, compare, merge, undo)

Command Centre `/admin/duplicates` (candidates.manage). Switches: `ops.duplicate_finder` (pages, nav "Duplicate CVs",
keep apart), `ops.duplicate_merge` (Merge, Undo, task `duplicates.finalise`), `ops.duplicate_cv_card` (card on a CV's
page), `ops.duplicate_profiles` (People Portal flag compare). Setting `duplicates.undo_days` (7, 1..30).

## Files
- `rules.ts` (pure): paths, `matchFields`, `cannotMergeReason`, fill rules (`FILL_GROUPS`, `planFill`), remarks
  append, `planRestore` (undo keeps fields staff changed since), `mergedCandidateNote`.
- `links.ts`: `CV_LINKS`, every table pointing at `cv_submissions.id` (key `"<table>.<column>"` = `cv_merges.moved_rows`
  key). Add new tables here (`grep cvSubmissionId src/db/schema`). Not moved: stage history, invoice lines.
- `queries.ts`: `listDuplicateGroups(ctx, page)`, `getPair(ctx, a, b)` (uses `getCvSubmission`, which logs contact
  views), `listMerges(ctx, page)`, `duplicatesForCv(ctx, id)`, `getProfileFlagPair(ctx, flagId)`.
- `service.ts`: `mergeCvs`, `undoMerge`, `dismissPair`, `finaliseDueMerges` (one transaction each, CVs locked
  `for update`). Audit: `cv.merged`, `cv.merge_undone`, `cv.duplicate_dismissed`, `cv.merge_finalised` (ids, codes and
  counts only).
- `actions.ts`, `schemas.ts`, `tasks.ts`.

## Rules
- Matching uses stored values only: phone (E.164), email (lower-case), passport blind index (never decrypted).
- Merge: the kept CV keeps its name, phone, trade, stage, stage history and remarks; a blank field group takes the
  other CV's values; the other's remarks are appended as "Merged from VSG-CV-x: ...". Linked rows move inside
  savepoints; a row that would break a unique rule or check stays with the merged CV. The merged CV gets
  `merged_into_id` (hidden from every CV list via `filterConditions`) and the /status note "This reference was
  combined with X. Please use X." Never merges an already merged CV or into one.
- `field_changes` keys are Drizzle property names (camelCase).
- Undo (until `undo_until`): refuses, listing them, when a moved row was deleted or changed CV; otherwise moves exactly
  `moved_rows` back, restores fields still holding what the merge wrote, restores the note, clears `merged_into_id`.
- People Portal accounts are never merged (own sign-in, sessions, consents): compare only, decided with Resolve.

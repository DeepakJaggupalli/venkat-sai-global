# Staff search (`src/modules/staff-search`)

One search for Command Centre staff: the page `/admin/search?q=` (a plain GET form, works without JavaScript) and the
Ctrl+K / Cmd+K palette (and the Search button in the top bar) on every Command Centre page. It is a finder only: each
result opens the record's own page, which checks everything again. No schema, no events, no tasks, no i18n (admin is
English).

## Files

| File | What |
|---|---|
| `sources.ts` | Client-safe. `RECORD_SOURCES`, `STAFF_SEARCH_SOURCES`, `SOURCE_META` (label, what it matches, switch, permission, "See all" list link), `StaffSearchHit` / `StaffSearchGroup`, `searchLimits` (clamps the settings), `phoneDigits`, `makeGroup`, `matchPages(sections, q, limit)` (Command Centre pages from the menu, already filtered by `filterNavSections` like the sidebar). |
| `schemas.ts` | Client-safe. `staffSearchSchema` (`q` trimmed 1..80, optional `sources` subset), `staffSearchPageSchema`, `STAFF_SEARCH_Q_MAX`. |
| `queries.ts` | Server. `loadSearchLimits()`, `availableSources(ctx)`, `searchStaff(ctx, q, { perGroup, sources? })` -> groups with hits (empty groups left out). |
| `actions.ts` | `searchStaffAction` (createAction): `requireStaff()`, `assertFeature("admin.global_search")`, 60 searches a minute per staff member, never logs or stores the text. |

UI: `src/app/admin/search/` (page, layout guard, loading) and `src/components/admin/staff-search/` (`search-button`,
`command-palette`, `palette-host`, `topbar-search` (server: reads the settings), `search-results`, `source-icons`).
The admin layout passes `topbarTools` to `PortalShell` -> `PortalTopbar` `tools` only while `admin.global_search` and
`admin.command_palette` are on; other portals pass nothing.

## Sources

| Source | Matches | Switch | Permission / scope | Opens | See all |
|---|---|---|---|---|---|
| Applicants and CVs | name, reference; 6+ phone digits match the end of the number | `search.cvs` | `candidates.view`; merged CVs (`merged_into_id`) left out | `/admin/cv-submissions/[id]` | `/admin/cv-submissions?q=` |
| People Portal candidates | name, legal name; email only with `candidates.view_contact` | `search.candidates` | `candidates.view`; not deleted, active account; hidden profiles only with `candidates.manage` | `/admin/candidates/[id]` | `/admin/candidates?q=` |
| Organisations | name, legal name | `search.employers` | `orgs.view`; not deleted | `/admin/organizations/[id]` | `/admin/organizations?q=` |
| Requirements | reference, title, company name | `search.requirements` | `requirements.view` | `/admin/requirements/[id]` | `/admin/requirements?q=` (open ones) |
| Test and training dates | date reference or title; booking reference or name | `search.bookings` | `recruitment.assessments` | `/admin/bookings/[slotId]` | `/admin/bookings` |
| Staff tasks | title | `search.tasks` (+ `ops.staff_tasks`) | any staff; `visibleTaskCondition(ctx)` | `/admin/tasks?task=[id]` | `/admin/tasks` |
| Pages | menu page and section names | `search.pages` | the menu's own permission and switch filter | the page | none |

Order: exact reference first, then the newest (tasks: open first; candidates: most recently active).

## Privacy

Results carry names, references, titles, dates and a status word only: never a phone number, email, passport number
or note. Passport numbers are not searched here (the CV list does that for `candidates.view_documents`). Recent
searches are not stored in the browser or on the server.

## Switches and settings

- `admin.global_search` (page, nav "Search", action); `admin.command_palette` (top bar button and shortcut);
  `search.cvs`, `search.candidates`, `search.employers`, `search.requirements`, `search.bookings`, `search.tasks`,
  `search.pages` (one per group).
- Settings, group "Staff search": `global_search.per_group` (5, 1..20), `global_search.min_chars` (2, 2..4).

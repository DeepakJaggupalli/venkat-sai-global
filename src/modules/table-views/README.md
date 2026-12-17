# Command Centre table tools (`src/modules/table-views`)

Sticky column headings, column choice, row density and saved filters on the five main Command Centre lists:
Applicants and CVs (`/admin/cv-submissions`), Candidates (`/admin/candidates`), Workforce requirements
(`/admin/requirements`, table view only), Jobs (`/admin/jobs`) and Leads (`/admin/leads`, the leads tab only).

The tools change how a list is shown, never what it holds: no query, sort or filter whitelist changes, and hidden
columns are only left out when the table renders. Every other DataTable caller (portals, public pages, the other
admin lists) passes none of the new props and renders exactly as before.

Table: `staff_table_views` (`src/db/schema/staff-table-views.ts`, migration 0025, layer 59), one row per staff member
and list: hidden column ids, density (null = the office default) and saved filters (`{ id, name, query }`, the list's
own whitelisted search parameters only, never rows). Deleted with the user (cascade) and by privacy erasure.

## Switches and settings

| Switch                         | What it gates                                                                    |
| ------------------------------ | -------------------------------------------------------------------------------- |
| `admin.table_tools`            | Everything below. Off: the five lists render exactly as before; rows are kept.   |
| `admin.table_sticky_headers`   | Headings stay in view; the wide table scrolls inside its own container.          |
| `admin.table_columns`          | The Columns part of the View menu and the stored hidden columns.                 |
| `admin.table_density`          | The Rows part of the View menu (comfortable / compact). Off: standard rows.      |
| `admin.table_saved_filters`    | The Saved filters menu and its actions. Off: hidden; saved filters are kept.     |

Settings (group "Command Centre tables"): `table_tools.saved_filters_max` (10, 1..30) saved filters per staff member
per list; `table_tools.compact_default` (false) compact rows for anyone who has not chosen.

## Public API

- `registry.ts` (client-safe): `TABLE_TOOLS`, `tableTool(key)`: path, permission, filter params (the page's FilterBar
  `paramKeys` plus `sort`/`dir`, never `page`) and the columns offered in the menu (`required`, optional `feature`).
  Keep it in step when one of the five pages gains a filter or a column.
- `rules.ts` (client-safe): `filterQuery`, `cleanHidden`, `cleanSavedFilters`, `nameTaken`.
- `queries.ts`: `getTableView(ctx, key)` -> `TableView | null` (null while `admin.table_tools` is off or without the
  list's permission; each part empty or null while its switch is off).
- `actions.ts`: `saveHiddenColumnsAction`, `saveDensityAction`, `saveFilterAction`, `renameFilterAction`,
  `deleteFilterAction`. Each: master switch + its part (`assertFeature`), `requireStaff(<list permission>)`, zod; the
  service re-checks the permission, the column ids and the query, and writes only the caller's own row.
- UI: `<TableViewMenu view chips />` (`src/components/admin/table-views/table-view-menu.tsx`) in the FilterBar
  `actions` slot. DataTable props: `hiddenColumns`, `density`, `stickyHeader`; column flag `hideable: false`.

## Adding a list

Add its key to `STAFF_TABLE_KEYS` (schema change), an entry in `registry.ts`, then on the page:
`const view = await getTableView(ctx, "<key>")`, pass `hiddenColumns`, `density`, `stickyHeader` to the table and
`<TableViewMenu view={view} chips={...} />` to `FilterBar actions` only when `view` is not null.

## Privacy and permissions

Each list's existing view permission (`candidates.view`, `requirements.view`, `jobs.view`, `leads.view`); no new key.
Personal preferences only, so no audit rows. Labels are English (Command Centre).

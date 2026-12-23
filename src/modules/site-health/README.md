# Site health watch (`src/modules/site-health`)

A free check, every 15 minutes, that the live site answers. It runs on GitHub Actions
(`.github/workflows/site-health.yml`), not on the site, so it still reports when the site itself is down. No tables, no
migration, no secrets.

## What is checked

| Step | Address | Passes when |
|---|---|---|
| Home page | `APP_URL` + `/` | HTTP status below 400 (redirects followed) |
| Jobs page | `APP_URL` + `HEALTH_JOBS_PATH` (default `/requirements`) | HTTP status below 400 |
| Health check | `APP_URL` + `/api/v1/health` | HTTP 200 and the body contains `"status":"ok"` (the database answered within 3 seconds) |

Each request: `curl --fail --location --max-time 30 --retry 2 --retry-delay 10`. The log prints status codes only.

## Email when a check fails

A failed step fails the run. GitHub then emails the person who last changed the schedule in the workflow file (normally
the repository owner), when their GitHub notification settings allow it (GitHub, Settings, Notifications, Actions). This
is up to GitHub; the site sends nothing.

## Switches and settings

- Repository variables (GitHub, the repository, Settings, Secrets and variables, Actions, Variables). GitHub cannot read
  the site's switches, so the watch follows these:
  - `SITE_HEALTH_CHECK`: `off` stops the check (unset or any other value = on).
  - `APP_URL`: the site address (default `https://venkat-sai-global.vercel.app`, the same as the task scheduler).
  - `HEALTH_JOBS_PATH`: the jobs page to check, starting with `/` (default `/requirements`).
- `system.health_route` (Modules): the public `GET /api/v1/health`. Off: it answers 404 `{ "status": "off" }`, so the
  watch fails; set `SITE_HEALTH_CHECK` to `off` too. When the switch cannot be read (database down) the route counts as
  on, so the 503 is still reported.
- `system.health_card` (Modules): the "Site health watch" card on System (`/admin/system`, permission `system.jobs`).
- Setting `site_health.repo_url` (Settings, Site health): `https://github.com/<owner>/<repository>`, used only for the
  "Open run history" link. Anything else is ignored (no link).

## Health route body

`status`, `version`, `uptimeSeconds`, `time` and `checks.database` (`status`, `latencyMs`). Never the environment,
settings, error text or host names. `Cache-Control: no-store`.

## Notes for the owner

- GitHub pauses scheduled workflows after 60 days without activity in the repository; re-enable it on the Actions tab.
- On a private repository each run uses at least one Actions minute: about 2,900 minutes a month at every 15 minutes
  (4 runs an hour). Public repositories do not use minutes.
- Scheduled runs can start a few minutes late when GitHub is busy.

## Public API

`siteHealthInfo()` (`queries.ts`, server only): `{ routeOn, repoUrl, runsUrl }`. `normaliseRepoUrl(value)`.

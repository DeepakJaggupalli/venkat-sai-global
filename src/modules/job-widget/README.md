# Job widget (`src/modules/job-widget`)

A "latest openings" box that ITIs, polytechnics and partner websites paste into their own pages as an iframe. Switch:
`site.job_widget` (Settings, Modules). Nothing is stored: the code staff copy carries the options.

- **Widget:** `GET /embed/openings?limit=&trade=&country=&theme=&ref=` (`src/app/embed/openings/route.ts`). A route
  handler, not a page: the site layouts add the cookie banner, analytics and client scripts, and the widget must be a
  small script-free page that sets no cookies. Always HTTP 200; a neutral box links to the website while the widget or
  `site.requirements` is off, when nothing matches, or when loading fails. `Cache-Control: public, max-age=60,
  s-maxage=300, stale-while-revalidate=240` (at most about 10 minutes old; the same for every visitor, never reads
  cookies), `X-Robots-Tag: noindex`. A failed load is never cached (`no-store`).
- **Data:** the newest published requirement posters with the query and card mapping of `loadPosterPage`
  (`src/components/public/requirements/data.ts`, the data behind `/requirements`), so the widget never shows what that
  page would not. Unlike `loadPosterPage` a failed load throws, so it is never shown as "no openings". Each opening links to its
  `/requirements/<slug>` page in a new tab with `utm_source=job_widget&utm_medium=embed` and `utm_campaign=<ref>`.
- **Framing:** only `/embed/openings` may be framed by other sites: `FRAMEABLE_PATHS` in `src/proxy.ts` gives it
  `frame-ancestors *` and skips the session-cookie refresh there; `next.config.ts` sends `X-Frame-Options: SAMEORIGIN`
  on every other path. Covered by `frame-headers.test.ts`.
- **Command Centre:** `/admin/content/job-widget` (`content.view`): options, live preview (iframe) and the snippet with a
  copy button.

## Options

| Param | Values | Default |
|---|---|---|
| `limit` | 1 to 10 (larger numbers are clamped) | 5 |
| `trade` | a trade slug from `src/modules/seo-landing/registry.ts` (matched on poster titles and trade lines like the trade landing pages) | every trade |
| `country` | ISO 3166-1 alpha-2 destination | every country |
| `theme` | `light`, `dark` | `light` |
| `ref` | partner reference, sanitised to a lower-case slug (at most 60 characters) and sent as `utm_campaign` | none |

Invalid values fall back to their default one by one; the widget never fails on its query string.

## Public API

| File | Exports |
|---|---|
| `schemas.ts` (client-safe) | `WIDGET_THEMES`, `WIDGET_LIMIT`, `WidgetOptions`, `WidgetTheme`, `widgetParamsSchema`, `parseWidgetParams`, `sanitizePartnerRef` |
| `links.ts` (client-safe) | `EMBED_OPENINGS_PATH`, `EMBED_HEIGHT`, `EMBED_TITLE`, `WIDGET_UTM`, `embedPath`, `embedSnippet`, `trackedPath` |
| `view.ts` (pure) | `WidgetView`, `WidgetOpening`, `pickOpenings`, `tradesLine`, `buildWidgetView`, `noticeView` |
| `render.ts` (pure) | `WIDGET_HEADING`, `renderWidgetPage` (the whole HTML page; every value escaped) |
| `queries.ts` (server-only) | `loadWidgetView(options)`, `widgetBuilderChoices()` (trade and country options for the builder) |

Tests: `schemas.test.ts`, `links.test.ts`, `view.test.ts`, `render.test.ts`, `queries.test.ts` (switches and loading,
mocked), `frame-headers.test.ts` (proxy CSP, cookie refresh and next.config X-Frame-Options), and the builder's render
test in `src/app/admin/content/job-widget/_components/job-widget-builder.test.tsx`.

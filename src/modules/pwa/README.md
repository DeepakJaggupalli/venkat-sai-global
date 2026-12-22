# pwa: install as app and offline worker tools

Workers put the website on the phone's home screen and save the free tools (worker tools, practice tests,
preparation guide, phrasebooks) to open them with no internet, for example in a camp abroad or on a bus.

Extends what was there: `src/app/manifest.ts`, the `InstallAppButton` (`site.install_app`), `public/sw.js` (one
service worker: push alerts and offline copies) and the worker tools registry. No second worker, no second button.

## Switches and settings

| Key | What it does |
|---|---|
| `site.offline_tools` | Save card on /tools, /offline, /offline/list, the refresh and the offline banner. Off: nothing is saved and copies already on a phone are removed on its next visit. |
| `site.offline_practice_tests` | Practice tests in the copies (parents `site.offline_tools`, `site.practice_tests`). |
| `site.offline_prep_guide` | Preparation guide in the copies (parents `site.offline_tools`, `site.prep_guide`). |
| `site.offline_phrasebooks` | Arabic for work and English for work in the copies (each also needs its own page switch). |
| `site.app_page` | /app (Get the app) and its card on /tools. |
| `site.app_shortcuts` | Manifest extras: `id`, maskable icon (/maskable-icon), shortcuts, `pwa.short_name`. Off: the previous manifest exactly. |
| `talent.install_app` | Install card on the People Portal home (parents portal.talent, site.install_app). Adults only. |

Settings (group "Install as app"): `offline_tools.refresh_days` (1..30, default 7), `pwa.short_name` (<= 12, blank = BRAND.shortName).

## Files

| File | Public API |
|---|---|
| `constants.ts` (client-safe) | `OFFLINE_CACHE`, `OFFLINE_CACHE_PREFIX`, `OFFLINE_SAVED_KEY`, `OFFLINE_SAVED_HEADER`, message types, `OFFLINE_PAGE_PATH`, `OFFLINE_LIST_PATH`. public/sw.js keeps its own copy of these strings. |
| `offline-pages.ts` (client-safe) | `OFFLINE_PAGES` ({ id, path, offlineFeature, pageFeature, lang }) |
| `queries.ts` | `offlinePagesFor(locale)`, `offlineLinks(entries, locale, toolsT, t)`, `offlineRefreshDays()` |
| `manifest.ts` | `appManifest()`, `previousManifest()`, `MASKABLE_ICON_PATH` |
| `i18n.ts` | `workerOfflineT(locale)`, `getWorkerOfflineT(lang)` (both wrapped with `overrideT`, Website text scope `worker-offline`), label builders |
| `types.ts` | client label types |

Routes: `/app`, `/offline`, `/offline/list` (JSON `{ version, refreshDays, paths }`, 404 while off), `/maskable-icon`.
Components (`src/components/pwa`): `SaveOfflineCard` (/tools), `OfflineToolsSync` (public layout), `TalentInstallCard`
(People Portal home), `OfflineSavedList` (/offline).

## How saving works

1. The Save card posts `{ type: "vsg-offline-save", paths }` to /sw.js (registered by the card when needed).
2. The worker fetches each public path with `credentials: "omit"` (no cookies, so never anything personal), stores
   it and the `/_next/static/` files its HTML and CSS name in `vsg-offline-v1`, each with an `x-vsg-saved-at` header.
3. The device keeps `{ at, lang }` in localStorage `vsg_offline_saved_at`. Nothing is sent to the server and saves
   are not counted.
4. The fetch handler answers only while copies exist: navigations to public pages network first, then the saved copy
   (any language of that page), then the saved /offline page; `/_next/static/` saved copy first. Signed-in areas,
   portals, APIs, private links and POSTs always pass through. With nothing saved the site behaves as before.
5. `OfflineToolsSync` refreshes from /offline/list once copies are older than `offline_tools.refresh_days`; when the
   switch is off it deletes every `vsg-offline-` cache and the saved date.

## Translations for native-speaker review

`src/i18n/messages/hi/worker-offline.json`, `src/i18n/messages/te/worker-offline.json` (all keys) and
`tool.app.title` / `tool.app.text` in `hi/worker-tools.json` and `te/worker-tools.json` were written by a developer:
please have a Hindi and a Telugu speaker check them (Website text can correct any line without a release).
